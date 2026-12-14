// Optional stdio MCP provider for the experimental Codex TUI status line.
// All paths are derived from the installation and local Codex home, never from prompts.
import { createInterface } from 'node:readline'
import { readdir, lstat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const root = process.argv[2]
  ? resolve(process.argv[2])
  : fileURLToPath(new URL('../../', import.meta.url))
const { Sources, logRoots } = await import(pathToFileURL(join(root, 'src/files.js')).href)
const { snapshot } = await import(pathToFileURL(join(root, 'src/ledger.js')).href)
const sessions = process.argv[3] ? join(resolve(process.argv[3]), 'sessions') : logRoots().codex
const uri = 'ui://tokko/statusline'
const tool = {
  name: 'statusline',
  title: 'Tokko',
  description: 'Local status line for Codex. No conversation data is returned by this tool.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: uri }] } },
}
const number = new Intl.NumberFormat('en-US')
const valid = (n) => Number.isSafeInteger(n) && n >= 0

// Keep at most one displayed thread. A filename match is only a hint.
// Require a matching thread ID in the parsed log before showing attribution.
async function find(dir, id, depth = 0) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('-' + id + '.jsonl')) return join(dir, entry.name)
  }
  if (depth < 3)
    for (const entry of entries
      .filter((e) => e.isDirectory() && /^\d{2,4}$/.test(e.name))
      .sort((a, b) => b.name.localeCompare(a.name))) {
      const file = await find(join(dir, entry.name), id, depth + 1)
      if (file) return file
    }
}
let cache
async function refresh(c) {
  if (!c.path) {
    if (c.retry > Date.now()) return
    c.retry = Date.now() + 5000
    c.path = await find(sessions, c.id)
    if (!c.path) return
    c.source = new Sources({ agent: 'codex', files: [c.path] })
  }
  if (!(await lstat(c.path)).isFile()) throw Error()
  const { sessions: logs, warnings } = await c.source.poll({ live: true })
  const log = logs.find((s) => s.id === c.id)
  if (!log) {
    c.report = null
    return
  }
  if (c.revision === c.source.revision) return
  const r = snapshot([log], { redact: true, warnings })
  c.report = {
    done: r.done,
    count: r.count,
    added: r.added,
    total: r.total,
    warning: r.warnings.length > 0,
  }
  c.revision = c.source.revision
}
async function footer(thread) {
  if (!thread?.id || typeof thread.id !== 'string') return null
  if (cache?.id !== thread.id) cache = { id: thread.id }
  const c = cache
  if (!c.pending)
    c.pending = refresh(c)
      .catch(() => {
        c.path = null
        c.report = null
        c.revision = null
      })
      .finally(() => {
        c.pending = null
      })
  // The older client has a one-second read deadline. Let slow log scans finish in the background.
  let timer
  await Promise.race([
    c.pending,
    new Promise((r) => {
      timer = setTimeout(r, 120)
    }),
  ])
  clearTimeout(timer)
  const row = ['TOKKO']
  const state = thread.agent?.state
  if (['working', 'ready', 'waiting', 'thinking', 'starting'].includes(state)) row.push(state)
  const r = c.report
  const u = thread.usage?.total
  const total =
    valid(u?.total_input_tokens) && valid(u?.output_tokens)
      ? u.total_input_tokens + u.output_tokens
      : r?.total
  row.push(valid(total) && total > 0 ? number.format(total) + ' tokens' : 'waiting for usage')
  if (r?.count) row.push(r.done + '/' + r.count + ' done', number.format(r.added) + ' added')
  else row.push(r ? 'no plan' : 'waiting for log')
  const pct = thread.usage?.context?.used_percentage
  if (Number.isFinite(pct)) row.push(Math.round(pct) + '% context')
  if (r?.warning || c.pending || (r && r.total !== total)) row.push('partial')
  return row.join('  ·  ')
}
async function respond(method, p) {
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: '2025-06-18',
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'tokko-footer', version: '0.1.2' },
      }
    case 'ping':
      return {}
    case 'tools/list':
      return { tools: [tool] }
    case 'tools/call':
      return { content: [{ type: 'text', text: 'Use the Codex status line picker.' }] }
    case 'resources/list':
      return { resources: [{ name: 'Tokko', uri, mimeType: 'application/json' }] }
    case 'resources/templates/list':
      return { resourceTemplates: [] }
    case 'resources/read':
      if (p.uri !== uri) throw Error()
      return {
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(await footer(p._meta?.['com.openai/codex-statusline-state']?.thread)),
          },
        ],
      }
    default:
      throw Error()
  }
}
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let id = null
  try {
    const req = JSON.parse(line)
    if (req?.id == null) continue
    id = req.id
    const result = await respond(req.method, req.params || {})
    console.log(JSON.stringify({ jsonrpc: '2.0', id, result }))
  } catch {
    console.log(
      JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid request' } }),
    )
  }
}
