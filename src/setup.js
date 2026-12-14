import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import {
  access,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rmdir,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { logRoots } from './files.js'

const source = fileURLToPath(new URL('../', import.meta.url))
const execute = promisify(execFile)
const hosts = [
  'codex',
  'claude',
  'opencode',
  'pi',
  'omp',
  'gemini',
  'copilot',
  'cursor-agent',
  'warp',
  't3',
]
const windows = process.platform === 'win32'
async function probe(name, logs) {
  const result = { name, executable: false, version: null }
  if (logs) {
    try {
      if (!(await stat(logs)).isDirectory()) throw Error()
      await access(logs, constants.R_OK | constants.X_OK)
      result.logs = 'readable'
    } catch (error) {
      result.logs = error.code === 'ENOENT' ? 'missing' : 'check permissions'
    }
  }
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    // Skip implicit working-directory executables and never invoke a shell.
    if (!path.isAbsolute(dir) || path.resolve(dir) === process.cwd()) continue
    for (const suffix of windows ? ['.exe', '.cmd', '.bat'] : ['']) {
      const file = path.join(dir, name + suffix)
      try {
        if (!(await stat(file)).isFile()) continue
        await access(file, constants.X_OK)
      } catch {
        continue
      }
      result.executable = true
      if (!suffix || suffix === '.exe') {
        try {
          const { stdout } = await execute(file, ['--version'], {
            timeout: 2500,
            maxBuffer: 4096,
            windowsHide: true,
            killSignal: 'SIGKILL',
            env: {
              ...process.env,
              DO_NOT_TRACK: '1',
              DISABLE_TELEMETRY: '1',
              CI: 'true',
              CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
              DISABLE_AUTOUPDATER: '1',
            },
          })
          result.version =
            /\b\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[a-z]+(?:\.\d+)?)?\b/.exec(stdout)?.[0] || null
        } catch {
          /* Keep presence separate from a successful version probe. */
        }
      }
      return result
    }
  }
  return result
}

// Only these release assets are copied. Never recursively copy a checkout,
// an agent configuration directory, session history, or arbitrary hidden files.
const assets = [
  'package.json',
  'LICENSE',
  'tokko.cmd',
  'bin/tokko.js',
  'src/cli.js',
  'src/files.js',
  'src/render.js',
  'src/ledger.js',
  'src/tasks.js',
  'src/common.js',
  'src/adapters.js',
  'src/setup.js',
  'integrations/codex/client.js',
  'integrations/secondary/adapter.js',
  'integrations/secondary/omp.js',
  'integrations/secondary/pi.js',
  'integrations/secondary/opencode.js',
  'integrations/claude/.claude-plugin/plugin.json',
  'integrations/claude/hooks/hooks.json',
  'integrations/claude/hooks/register.js',
  'fixtures/settings.jsonl',
  'skills/tokko/SKILL.md',
]
async function bundle() {
  const map = new Map()
  // A stored checksum also protects edits when removing via the staged CLI.
  const digest = createHash('sha256')
  for (const rel of assets) {
    const from = path.join(source, rel)
    if (!(await lstat(from)).isFile()) throw Error()
    const data = await readFile(from)
    map.set(rel, data)
    digest.update(rel).update(String(data.length)).update(data)
  }
  map.set(
    'INSTALL.txt',
    Buffer.from(
      'Tokko local copy. Remove with tokko init --remove using the same release.\n' +
        digest.digest('hex') +
        '\n',
    ),
  )
  return map
}

function directories(files) {
  const dirs = new Set()
  for (const file of files.keys()) {
    let dir = path.posix.dirname(file)
    while (dir !== '.') {
      dirs.add(dir)
      dir = path.posix.dirname(dir)
    }
  }
  return [...dirs].sort()
}

async function matches(root, files, dirs) {
  // Validate the entire tree before touching any file, rejecting additional
  // files, missing files and directory or file symlinks.
  const expected = new Set([...dirs, ...files.keys()])
  for (const dir of ['', ...dirs]) {
    const entries = await readdir(path.join(root, dir), { withFileTypes: true })
    for (const entry of entries) {
      const rel = path.posix.join(dir, entry.name)
      if (!expected.delete(rel)) return false
      if (files.has(rel)) {
        if (!entry.isFile() || !files.get(rel).equals(await readFile(path.join(root, rel))))
          return false
      } else if (!entry.isDirectory()) return false
    }
    if (dirs.some((sub) => path.posix.dirname(sub) === (dir || '.') && expected.has(sub))) return false
  }
  return expected.size === 0
}

async function stage(root, remove) {
  let existing
  try {
    existing = await lstat(root)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (remove && !existing) return 'Already absent'
  const files = await bundle()
  const dirs = directories(files)
  if (existing) {
    if (!existing.isDirectory() || !(await matches(root, files, dirs))) return null
    if (!remove) return 'Already staged'
    for (const file of files.keys()) await unlink(path.join(root, file))
    for (const dir of dirs.reverse()) await rmdir(path.join(root, dir))
    await rmdir(root)
    return 'Removed'
  }
  // Exclusive creation. Roll back only the paths created by this invocation.
  await mkdir(root, { mode: 0o700 })
  const created = [],
    folders = [root]
  try {
    for (const dir of dirs) {
      const target = path.join(root, dir)
      await mkdir(target, { mode: 0o700 })
      folders.push(target)
    }
    for (const [file, data] of files) {
      const target = path.join(root, file)
      await writeFile(target, data, { flag: 'wx', mode: file === 'bin/tokko.js' ? 0o700 : 0o600 })
      created.push(target)
    }
  } catch (error) {
    for (const file of created) await unlink(file).catch(() => {})
    for (const dir of folders.reverse()) await rmdir(dir).catch(() => {})
    throw error
  }
  return 'Staged'
}

export async function setup(mode, opts) {
  const fail = (text) => {
    process.stderr.write('Tokko · ' + text + '\n')
    return 1
  }
  try {
    const root = path.join(await realpath(opts.project || process.cwd()), '.tokko')
    let action = mode === 'doctor' ? 'Diagnostics' : 'Preview'
    const lines = []
    let clients = []
    if (opts.apply || opts.remove) {
      action = await stage(root, opts.remove)
      if (!action)
        return fail(
          'Local copy differs or contains extra files. Preserved. Inspect it or use the matching release.',
        )
    } else {
      const roots = logRoots()
      clients = await Promise.all(
        hosts.filter((h) => !opts.agent || opts.agent === h).map((h) => probe(h, roots[h])),
      )
      lines.push('Node ' + process.versions.node + '  ' + process.platform + ' ' + process.arch)
      for (const c of clients) {
        const label = c.executable ? c.version || 'found, version unknown' : 'not on PATH'
        lines.push(c.name.padEnd(14) + label + (c.logs ? '  |  log directory ' + c.logs : ''))
      }
      try {
        const info = await lstat(root)
        lines.push(
          info.isDirectory()
            ? 'Local setup directory exists. Check its contents before changing it.'
            : 'Local setup destination is occupied.',
        )
      } catch (error) {
        lines.push(
          error.code === 'ENOENT' ? 'Local copy absent. Optional.' : 'Cannot inspect local copy.',
        )
      }
    }
    if (!opts.remove) {
      if (!opts.apply)
        lines.push(
          'init --apply stages a local CLI, demo, integrations and optional skill.',
          'No global install or host settings changes. init --remove checks every staged file first.',
        )
      if (!opts.redact)
        lines.push(
          'After setup, run these from the selected project',
          '  node .tokko/bin/tokko.js demo',
          '  node .tokko/bin/tokko.js codex   (separate App Server client)',
          '  claude --plugin-dir ./.tokko/integrations/claude   (one session)',
          '  node .tokko/bin/tokko.js init --remove',
        )
      lines.push(
        'Stock Codex has no verified native /tokko. Claude requires mods and process permissions.',
        'Other clients need separate integration checks. Detection alone cannot verify support.',
        'If logs are absent, try demo or --file with an exported JSONL session.',
      )
    }
    const body = ['Tokko  |  ' + action, ...lines].join('\n')
    const output = opts.json
      ? JSON.stringify({ action, clients, lines })
      : opts.markdown
        ? '~~~text\n' + body + '\n~~~'
        : body
    process.stdout.write(output + '\n')
    return 0
  } catch {
    return fail('Setup unavailable. Check the project, package contents and file permissions.')
  }
}
