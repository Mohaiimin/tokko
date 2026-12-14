// Read only named files or the two documented log stores. A watch retains compact
// events and file fingerprints in memory, never log text or open file handles.
import { createHash } from 'node:crypto'
import { lstat, open, readdir, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { normalize } from './adapters.js'

const MAX_LINE = 16 * 1024 * 1024
const CHUNK = 64 * 1024
const utf8 = new TextDecoder('utf-8', { fatal: true })
const malformed = 'Skipped malformed JSONL or invalid UTF-8. Usage may be incomplete.'
const unavailable = 'Could not read a log. Check the file path and read permissions.'
const sidechain =
  'Subagent history selected explicitly. Overlap without common request IDs is uncertain.'
const mixed = 'Multiple session IDs in one file. Skipped records outside the first session.'
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const field = (value) => (typeof value === 'string' && value.length ? value : undefined)

// Compare recorded strings. Never stat, expand or follow a path supplied by a log.
function directory(value) {
  if (!field(value)) return
  if (/^(?:[a-z]:[\\/]|\\\\)/i.test(value)) {
    const windows = path.win32
      .normalize(value)
      .replace(/^\\\\\?\\UNC\\/i, '\\\\')
      .replace(/^\\\\\?\\/, '')
    return windows.toLowerCase().replace(/\\$/, '')
  }
  if (value.startsWith('/')) return path.posix.normalize(value).replace(/\/$/, '') || '/'
}

export function logRoots(env = process.env) {
  return {
    codex: path.join(env.CODEX_HOME || path.join(homedir(), '.codex'), 'sessions'),
    claude: path.join(env.CLAUDE_CONFIG_DIR || path.join(homedir(), '.claude'), 'projects'),
  }
}

async function discover(root, host, files, warnings) {
  let contents
  try {
    contents = await readdir(root, { withFileTypes: true })
  } catch (error) {
    if (error.code !== 'ENOENT')
      warnings.add('Cannot search a session directory. Check read permissions.')
    return
  }
  for (const entry of contents) {
    // Dirent checks also skip directory symlinks, including cyclic ones.
    if (host === 'claude' && (entry.name === 'subagents' || /^agent-.*\.jsonl$/.test(entry.name)))
      continue
    const file = path.join(root, entry.name)
    if (entry.isDirectory()) await discover(file, host, files, warnings)
    else if (entry.isFile() && /\.jsonl$/i.test(entry.name)) files.push({ file, host })
  }
}

function detect(r) {
  if (r.projectHash && r.sessionId) return 'gemini'
  if (r.type === 'title' && 'pad' in r && 'updatedAt' in r) return 'omp'
  if (r.type === 'session' && r.id && r.cwd) return r.origin ? 'omp' : 'pi'
  if (r.type === 'message' && r.message?.role && r.parentId !== undefined) return 'pi'
  if (
    [
      'session_meta',
      'event_msg',
      'response_item',
      'turn_context',
      'token_usage_record',
      'token_count',
      'user_message',
      'agent_message',
      'function_call',
      'function_call_output',
      'compacted',
    ].includes(r.type)
  )
    return 'codex'
  if (r.sessionId || ['assistant', 'user', 'system'].includes(r.type)) return 'claude'
}

function metadata(s, r) {
  const p = r.payload
  if (s.host === 'codex' && r.type === 'session_meta' && p) {
    const id = field(p.id) || field(p.thread_id) || field(p.session_id)
    // Subsequent Codex rows generally have no thread ID. A second header
    // changes their ownership until a header for the first thread returns.
    s.foreign = !!(s.id && id && s.id !== id)
    if (s.foreign) return
    const agent = p.source?.subagent
    s.id ??= id
    s.parentId ??= field(p.parent_thread_id) || field(agent?.thread_spawn?.parent_thread_id)
    s.forkedFrom ??= field(p.forked_from_id)
    s.child ||= !!(agent || s.parentId)
    s.cwd ??= field(p.cwd)
  } else if (s.host === 'codex' && r.type === 'turn_context' && !s.foreign) {
    s.cwd ??= field(p?.cwd)
  } else if (s.host === 'claude' && ['assistant', 'user', 'system', 'progress'].includes(r.type)) {
    s.child ??= !!r.isSidechain
    const id = s.child ? field(r.agentId) : field(r.sessionId)
    s.foreign = !!(
      (s.id && id && s.id !== id) ||
      (r.isSidechain != null && s.child !== !!r.isSidechain)
    )
    if (s.foreign) return
    if (s.child) s.parentId ??= field(r.sessionId)
    s.id ??= id
    s.cwd ??= field(r.cwd)
  } else if (s.host === 'gemini') {
    s.id ??= field(r.sessionId)
    s.child ||= r.kind === 'subagent'
  } else if (['pi', 'omp'].includes(s.host) && r.type === 'session') {
    s.id ??= field(r.id)
    s.cwd ??= field(r.cwd)
  }
}

function record(s, bytes, options) {
  let r
  try {
    const line = utf8.decode(bytes).trim()
    if (!line) return
    r = JSON.parse(line)
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error()
  } catch {
    s.warnings.add(malformed)
    return
  }
  s.host ??= detect(r) || options.agent
  if (!s.host) {
    s.warnings.add('Skipped a record before the log format could be identified. Try --agent.')
    return
  }
  // Pi and Oh My Pi have overlapping schemas, so an explicit choice wins.
  if (['pi', 'omp'].includes(s.host) && ['pi', 'omp'].includes(options.agent)) s.host = options.agent
  metadata(s, r)
  if (s.foreign) {
    s.warnings.add(mixed)
    return
  }
  if (
    (options.agent && s.host !== options.agent) ||
    (!options.explicit && s.child) ||
    (options.projectKey && s.cwd && directory(s.cwd) !== options.projectKey)
  ) {
    s.excluded = true
    s.events.length = 0
    return
  }
  if (s.child) s.warnings.add(sidechain)
  s.recognized = true
  try {
    for (const event of options.normalize(r, s.host, options)) s.events.push(event)
  } catch {
    s.warnings.add('Skipped a record the adapter could not decode. Usage may be incomplete.')
  }
}

// Keep the byte offset of the first unfinished line. Its bytes are read again
// on growth, so an append can split a code point. Bound memory even if an agent
// writes a very long base64 payload or a malformed line with no terminator.
async function readLines(handle, s, options, live) {
  const buffer = Buffer.allocUnsafe(CHUNK)
  let parts = [],
    length = 0,
    position = s.offset
  while (position < s.size && !s.excluded) {
    const { bytesRead } = await handle.read(buffer, 0, Math.min(CHUNK, s.size - position), position)
    if (!bytesRead) throw new Error(unavailable)
    const block = buffer.subarray(0, bytesRead)
    let cursor = 0
    while (cursor < block.length && !s.excluded) {
      const lf = block.indexOf(10, cursor)
      const segment = block.subarray(cursor, lf < 0 ? block.length : lf)
      length += segment.length
      if (length > MAX_LINE) {
        s.skipping = true
        s.warnings.add('Skipped a JSONL line larger than 16 MiB. Usage may be incomplete.')
      }
      if (lf < 0) {
        if (!s.skipping) parts.push(Buffer.from(segment))
        else s.offset = position + bytesRead
        break
      }
      if (!s.skipping)
        record(s, parts.length ? Buffer.concat([...parts, segment], length) : segment, options)
      parts = []
      length = 0
      s.skipping = false
      cursor = lf + 1
      s.offset = position + cursor
    }
    position += bytesRead
  }
  if (!live && length && !s.skipping && !s.excluded) record(s, Buffer.concat(parts, length), options)
}

// A truncate/rewrite can grow past the old size between polls. Check both ends
// of the old prefix without hashing the entire transcript on every append.
async function fingerprint(handle, size) {
  const width = Math.min(size, 1024)
  const bytes = Buffer.alloc(width * 2)
  await handle.read(bytes, 0, width, 0)
  await handle.read(bytes, width, width, size - width)
  return hash(bytes)
}

async function scan(file, host, info, previous, options, live) {
  const { size, mtimeMs: mtime, ctimeMs: ctime, dev, ino } = info
  const same = live && previous && previous.dev === dev && previous.ino === ino
  if (same && previous.size === size && previous.mtime === mtime && previous.ctime === ctime)
    return previous
  const handle = await open(file, 'r')
  try {
    const append =
      same &&
      size > previous.size &&
      previous.fingerprint === (await fingerprint(handle, previous.size))
    const s = append ? { ...previous } : { host, offset: 0, events: [], warnings: new Set() }
    Object.assign(s, { dev, ino, size, mtime, ctime })
    await readLines(handle, s, options, live)
    if (live) s.fingerprint = await fingerprint(handle, size)
    return s
  } finally {
    await handle.close()
  }
}

export class Sources {
  #cache = new Map()
  #last
  #revision = 0

  get revision() {
    return this.#revision
  }

  constructor(options = {}) {
    const explicit = !!options.files?.length
    const project = options.project || process.cwd()
    const projectKey =
      explicit && !options.project ? undefined : directory(project) || directory(path.resolve(project))
    this.options = { normalize, ...options, explicit, projectKey }
  }

  async poll({ live = false } = {}) {
    const opts = this.options
    const warnings = new Set()
    const files = []
    if (opts.explicit) {
      for (const file of opts.files) files.push({ file: path.resolve(file) })
    } else {
      for (const [host, root] of Object.entries(logRoots(opts.env))) {
        if (!opts.agent || opts.agent === host) await discover(root, host, files, warnings)
      }
    }
    const next = new Map(),
      seen = new Set(),
      selected = []
    for (const { file, host } of files.sort((a, b) => a.file.localeCompare(b.file))) {
      let s
      try {
        const info = await (opts.explicit ? stat : lstat)(file)
        if (!info.isFile()) throw new Error(unavailable)
        const identity = info.ino ? `${info.dev}:${info.ino}` : await realpath(file)
        if (seen.has(identity)) continue
        seen.add(identity)
        s = await scan(file, host, info, this.#cache.get(file), opts, live)
      } catch {
        if (opts.explicit && !live) throw new Error(unavailable)
        warnings.add(unavailable)
        continue
      }
      if (live) next.set(file, s)
      if (s.excluded) continue
      if (opts.projectKey && directory(s.cwd) !== opts.projectKey) {
        if (s.recognized)
          warnings.add('Skipped a log without a recorded working directory. Try --file.')
        continue
      }
      for (const issue of s.warnings) warnings.add(issue)
      if (s.recognized) selected.push({ ...s, id: s.id || 'local-' + hash(file).slice(0, 16) })
    }
    // A file retains its state object only if scan observed no change. Reuse
    // the last snapshot so an idle watch can skip replaying a large ledger.
    if (
      live &&
      this.#last &&
      next.size === this.#cache.size &&
      [...next].every(([file, state]) => this.#cache.get(file) === state) &&
      JSON.stringify(this.#last.warnings) === JSON.stringify([...warnings])
    )
      return this.#last
    this.#cache = next
    this.#revision++

    // Rebuild grouped sessions from the current files, so renamed, removed or
    // replaced logs cannot leave stale events behind. Never merge by cwd.
    const groups = new Map()
    for (const { host, id, parentId, forkedFrom, cwd, mtime, events } of selected.sort(
      (a, b) => a.mtime - b.mtime,
    )) {
      const key = JSON.stringify([host, id])
      const previous = groups.get(key)
      groups.set(key, {
        host,
        id,
        cwd,
        mtime,
        parentId,
        forkedFrom,
        events: previous ? previous.events.concat(events) : events.slice(),
      })
    }
    const sessions = [...groups.values()].sort((a, b) => b.mtime - a.mtime)
    const result = { sessions: opts.latest ? sessions.slice(0, 1) : sessions, warnings: [...warnings] }
    this.#last = live ? result : undefined
    return result
  }
}
