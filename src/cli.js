import { readFile, stat } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { Sources } from './files.js'
import { snapshot } from './ledger.js'
import { checklist } from './tasks.js'
import { render } from './render.js'
import { amount, commands } from './common.js'
import { client } from '../integrations/codex/client.js'

const help = `Tokko   ·   What changed since the first plan?

  tokko [report]              Compact project snapshot
  tokko tasks | scope         Task breakdown or changes to the plan
  tokko context | tokens      Window estimate or processed tokens
  tokko agents | history      Agent or session breakdown
  tokko detail                Full report
  tokko demo [view]           Offline example with synthetic data only
  tokko watch [view]          Follow the selected logs. Ctrl+C to exit
  tokko doctor                Check installed clients and log directories
  tokko init                  Preview local setup. --apply or --remove to act
  tokko codex                 Start a separate Codex App Server client
                              Enter /tokko there. Requires Codex CLI

Sources
  --project DIR               Exact recorded working directory (default cwd)
  --agent codex|claude        Filter by host. Also pi, omp, gemini with --file
  --file PATH                 Explicit JSONL, repeatable. Skips home discovery
  --latest                    Most recently modified matching session
  --plan PATH                 Markdown checklist as fixed baseline
  --window N                  Fallback context capacity

Output
  --titles                    Opt in to showing short prompt excerpts
  --redact                    Remove names, identifiers and paths for sharing
  --json | --markdown         Machine-readable or shareable output
  --ascii   --no-color        Plain symbols and optional ANSI color suppression
  --budget N                  Advisory total limit across selected sessions
  --added-budget N            Advisory added-work limit across those sessions
  -h, --help                  Show this guide
  -v, --version               Print version

Use whole tokens or decimal suffixes, e.g. 150k or 2m.
Snapshot exit codes   0 within limits   1 invalid/no data   2 over limit
Task names may be sensitive. Review exports before sharing.
Use --file for exact selection. Default discovery reads Codex sessions and
Claude projects. Watch emits one JSON object per changed snapshot with --json.`

const flags = {
  ...Object.fromEntries(
    ['json', 'markdown', 'titles', 'latest', 'no-color', 'ascii', 'redact', 'apply', 'remove'].map(
      (key) => [key, { type: 'boolean' }],
    ),
  ),
  ...Object.fromEntries(
    ['agent', 'plan', 'project', 'window', 'budget', 'added-budget'].map((key) => [
      key,
      { type: 'string' },
    ]),
  ),
  file: { type: 'string', multiple: true },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
}
const views = [...commands, 'detail']
const cliError = (message) => {
  process.stderr.write('Tokko · ' + message + '\n')
  return 1
}
const write = (text) => process.stdout.write(text.trimEnd() + '\n')
const demo = fileURLToPath(new URL('../fixtures/settings.jsonl', import.meta.url))
const manifest = new URL('../package.json', import.meta.url)
const terminal = () => process.stdout.isTTY && process.env.TERM !== 'dumb'

async function run(argv) {
  let args
  try {
    args = parseArgs({ args: argv, options: flags, allowPositionals: true })
  } catch {
    return cliError('Unknown option or missing value. Try tokko --help.')
  }
  const {
    values: v,
    positionals: [mode = 'report', view, ...extra],
  } = args
  if (v.help || mode === 'help') {
    write(help)
    return 0
  }
  if (v.version) {
    write(JSON.parse(await readFile(manifest, 'utf8')).version)
    return 0
  }
  const acceptsView = mode === 'demo' || mode === 'watch'
  if (
    (!views.includes(mode) && !acceptsView && !['doctor', 'init', 'codex'].includes(mode)) ||
    extra.length ||
    (view !== undefined && (!acceptsView || !views.includes(view)))
  ) {
    return cliError('Unknown command. Try tokko --help.')
  }
  if (v.json && v.markdown) return cliError('Choose either --json or --markdown.')
  if ((v.apply && v.remove) || ((v.apply || v.remove) && mode !== 'init'))
    return cliError('Use init --apply or init --remove separately.')
  if (
    Object.values(v)
      .flat()
      .some((x) => typeof x === 'string' && !x.trim())
  )
    return cliError('Option values must be nonempty.')
  if (v.agent && !['codex', 'claude', 'pi', 'omp', 'gemini'].includes(v.agent))
    return cliError('Unknown host. See --agent in tokko --help.')
  const opts = {
    command: view || (mode === 'watch' ? 'report' : mode),
    width: process.stdout.columns || 80,
    color: !!terminal() && !v['no-color'] && !('NO_COLOR' in process.env) && !v.json && !v.markdown,
    ascii: !!v.ascii || process.env.TERM === 'dumb',
    redact: !!v.redact,
    titles: !!v.titles && !v.redact,
    json: !!v.json,
    markdown: !!v.markdown,
    files: v.file,
    agent: v.agent,
    project: v.project,
    latest: !!v.latest,
  }
  if (mode === 'init' || mode === 'doctor') {
    const allowed = [
      'json',
      'markdown',
      'redact',
      'no-color',
      'ascii',
      'project',
      'agent',
      'apply',
      'remove',
    ]
    if (Object.keys(v).some((name) => !allowed.includes(name)))
      return cliError('Setup and diagnostics do not take report flags.')
    const { setup } = await import('./setup.js')
    return setup(mode, { ...opts, apply: v.apply, remove: v.remove })
  }
  if (mode === 'demo') {
    if (v.file || v.plan || v.agent || v.project || v.latest)
      return cliError('Demo uses only bundled data. Omit file, plan and project selectors.')
    opts.files = [demo]
  }
  if (mode === 'codex' && (v.project || v.agent || v.file || v.latest || v.markdown || v.json))
    return cliError('The interactive Codex client uses its own thread in the current directory.')
  if (!opts.files && v.agent && !['claude', 'codex'].includes(v.agent))
    return cliError('Use --file to select an exported log for this host.')
  try {
    for (const [key, option] of [
      ['window', 'window'],
      ['budget', 'budget'],
      ['addedBudget', 'added-budget'],
    ]) {
      if (v[option] !== undefined) opts[key] = amount(v[option])
    }
    if (opts.window === 0) throw Error()
  } catch {
    return cliError('Use whole tokens with optional k or m suffix. Window must be positive.')
  }
  if (v.plan) {
    try {
      if (!(await stat(v.plan)).isFile()) throw Error()
      opts.plan = await readFile(v.plan, 'utf8')
    } catch {
      return cliError('Cannot read --plan. Check the file and permissions.')
    }
    try {
      checklist(opts.plan)
    } catch {
      return cliError('Use a Markdown checklist for --plan, e.g. - [ ] Build settings.')
    }
  }
  if (mode === 'codex')
    return client((session, options) => render(snapshot([session], options), options), opts)
  const source = new Sources(opts)
  if (mode === 'watch') return watch(source, opts)
  let poll
  try {
    poll = await source.poll()
  } catch {
    return cliError('Cannot read a log. Verify --file and read permissions.')
  }
  if (!poll.sessions.length) {
    for (const message of poll.warnings) process.stderr.write('Tokko · ' + message + '\n')
    return cliError(
      'No matching sessions. Check the exact project directory, Codex sessions or Claude projects. Try tokko demo or --file PATH.',
    )
  }
  // The synthetic snapshot must not depend on the package installation time.
  if (mode === 'demo') for (const session of poll.sessions) delete session.mtime
  opts.warnings = poll.warnings
  const result = snapshot(poll.sessions, opts)
  write(render(result, opts))
  return result.overBudget ? 2 : 0
}

export async function main(argv) {
  try {
    return await run(argv)
  } catch {
    return cliError('Report unavailable. Check the input format and permissions with tokko doctor.')
  }
}

// Serial polling keeps writes ordered even on slower disks. A watch never holds
// an agent's log open between refreshes or edits the agent's terminal.
async function watch(source, opts) {
  const { stdin, stdout } = process
  const screen = terminal() && !opts.json && !opts.markdown
  const keys = screen && stdin.isTTY && typeof stdin.setRawMode === 'function'
  const wasRaw = stdin.isRaw
  let stopped = false,
    wake,
    prev,
    lastHint,
    offset = 0
  let revision, current, rendered, layout
  const refresh = () => wake?.()
  const stop = () => {
    stopped = true
    refresh()
  }
  const key = (buffer) => {
    const input = buffer.toString()
    if (['q', '\x03', '\x04'].includes(input)) return stop()
    const command = {
      r: 'report',
      t: 'tasks',
      s: 'scope',
      c: 'context',
      d: 'detail',
      h: 'history',
      a: 'agents',
      u: 'tokens',
    }[input]
    if (typeof command === 'string') {
      opts.command = command
      offset = 0
    } else if (['j', '\x1b[B'].includes(input)) offset++
    else if (['k', '\x1b[A'].includes(input)) offset--
    refresh()
  }
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP']
  for (const signal of signals) process.once(signal, stop)
  try {
    if (screen) {
      stdout.write('\x1b[?1049h\x1b[?25l')
      stdout.on('resize', refresh)
    }
    if (keys) {
      stdin.setRawMode(true)
      stdin.on('data', key)
      stdin.resume()
    }
    while (!stopped) {
      const { sessions, warnings } = await source.poll({ live: true })
      if (stopped) break
      opts.width = stdout.columns || 80
      opts.warnings = warnings
      let frame = ''
      if (sessions.length) {
        if (source.revision !== revision) {
          current = snapshot(sessions, opts)
          layout = undefined
          revision = source.revision
        }
        const key = opts.command + '/' + opts.width
        if (layout !== key) {
          rendered = render(current, opts)
          layout = key
        }
        frame = rendered
        lastHint = undefined
      } else {
        current = rendered = undefined
        const hint = ['Waiting for matching logs. Check --project or --file.', ...warnings].join('\n')
        if (screen) frame = hint
        else if (lastHint !== hint) {
          process.stderr.write(hint + '\n')
          lastHint = hint
        }
      }
      if (screen) {
        const lines = frame.split('\n')
        const height = Math.max(1, (stdout.rows || 24) - 2)
        offset = Math.max(0, Math.min(offset, lines.length - height))
        const guide = keys
          ? 'q quit  j/k scroll  r summary  t tasks  s scope  d detail  c context  h history'
          : 'Ctrl+C to exit'
        frame = lines.slice(offset, offset + height).join('\n') + '\n' + guide.slice(0, opts.width)
        if (prev !== frame) stdout.write('\x1b[H\x1b[2J' + frame)
      } else if (frame && prev !== frame) {
        write((prev && opts.markdown ? '\n---\n\n' : '') + frame)
      }
      prev = frame
      if (!stopped)
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 750)
          wake = () => {
            clearTimeout(timer)
            resolve()
          }
        })
    }
    return 0
  } finally {
    for (const signal of signals) process.off(signal, stop)
    if (keys) {
      stdin.off('data', key)
      stdin.setRawMode(!!wasRaw)
      stdin.pause()
    }
    if (screen) {
      stdout.off('resize', refresh)
      stdout.write('\x1b[?25h\x1b[?1049l')
    }
  }
}
