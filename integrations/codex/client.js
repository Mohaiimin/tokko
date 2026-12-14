import { statSync } from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface, clearLine, cursorTo } from 'node:readline'
import { amount, commands, clean } from '../../src/common.js'

// Windows cannot spawn npm's .cmd shim without a shell. Prefer the native
// executable or invoke the adjacent official npm entry point with Node.
// Keep untrusted project paths and ordinary prompt text out of shell parsing.
export function codexLaunch(platform = process.platform, envPath = process.env.PATH, exists = isFile) {
  const args = ['app-server', '--listen', 'stdio://']
  if (platform !== 'win32') return ['codex', args]
  for (const entry of (envPath || '').split(';')) {
    const dir = entry.replace(/^"|"$/g, '')
    if (!path.win32.isAbsolute(dir)) continue
    const exe = path.win32.join(dir, 'codex.exe')
    if (exists(exe)) return [exe, args]
    if (!exists(path.win32.join(dir, 'codex.cmd'))) continue
    const root =
      path.win32.basename(dir) === '.bin'
        ? path.win32.dirname(dir)
        : path.win32.join(dir, 'node_modules')
    const script = path.win32.join(root, '@openai', 'codex', 'bin', 'codex.js')
    if (exists(script)) return [process.execPath, [script, ...args]]
  }
  throw new Error('Codex unavailable on PATH')
}

function isFile(file) {
  try {
    return statSync(file).isFile()
  } catch {
    return false
  }
}

// A separate terminal client. Only the ordinary input queue can start a turn.
// The snapshot function has no handle to the backend or input queue.
export function client(view, options = {}) {
  const { stdin, stdout } = process
  const tty = stdin.isTTY && stdout.isTTY && process.env.TERM !== 'dumb'
  let launch
  try {
    launch = codexLaunch()
  } catch {
    console.error('Cannot find Codex. Add codex.exe or the official npm installation to PATH.')
    return 1
  }
  const child = spawn(...launch, {
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
  })
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  const prompt = createInterface({ input: stdin, output: stdout, terminal: Boolean(tty) })
  const waiting = new Map(),
    queue = [],
    events = []
  let thread,
    serial = 0,
    busy = false,
    ended = false,
    panel = null,
    budget = options.budget
  let hide = !!options.redact
  let deferred = [],
    scroll = 0,
    deferredSize = 0,
    stream = ''
  const write = (s) => stdout.write(s)
  function focus() {
    // Keep partial output out of scrollback and the report. Redraw only this
    // prompt until the final message can be committed in its original order.
    const room = Math.max(0, Math.min(80, Math.floor(((stdout.columns || 80) - 24) / 2)))
    const preview =
      !panel && stream && room ? '… ' + Array.from(clean(stream)).slice(-room).join('') + '  ·  ' : ''
    prompt.setPrompt(busy ? preview + 'working › ' : 'ready › ')
    if (tty && !ended) prompt.prompt(true)
  }
  function print(text) {
    if (tty) {
      clearLine(stdout, 0)
      cursorTo(stdout, 0)
    }
    write(text + '\n')
    focus()
  }
  function output(text) {
    if (!panel || !tty) return print(text)
    deferredSize += text.length
    if (deferredSize <= 1_000_000) deferred.push(text)
    else if (deferredSize - text.length <= 1_000_000)
      deferred.push('Output clipped. See the host transcript.')
    if (!busy) print('Turn complete · /close to return')
  }
  function close() {
    if (panel && tty) {
      write('\x1b[?1049l')
      if (deferred.length) print(deferred.join('\n'))
    }
    panel = null
    deferred = []
    deferredSize = 0
    focus()
  }
  function show(command, reset = true) {
    if (tty) {
      if (!panel) write('\x1b[?1049h')
      write('\x1b[H\x1b[2J')
    }
    panel = command
    if (reset) scroll = 0
    const body = view(
      { host: 'codex', id: thread, events, cwd: process.cwd(), busy },
      { ...options, redact: hide, budget, command, width: stdout.columns || 80 },
    )
    const rows = body.split('\n'),
      limit = tty ? Math.max(3, stdout.rows - 4) : rows.length
    scroll = Math.max(0, Math.min(scroll, rows.length - limit))
    const nav = rows.length > limit ? '/next /prev · ' : ''
    print(
      rows.slice(scroll, scroll + limit).join('\n') +
        '\n' +
        nav +
        '/tokko tasks · /close · ' +
        (busy ? 'Working' : 'Idle') +
        ' · queued ' +
        queue.length,
    )
  }
  const resize = () => {
    if (panel) show(panel, false)
  }
  stdout.on('resize', resize)
  function end(code = 0) {
    if (ended) return
    ended = true
    close()
    stdout.off('resize', resize)
    prompt.close()
    child.stdin.end()
    const stop = setTimeout(() => child.kill(), 1500)
    stop.unref()
    process.exitCode = code
  }
  function failure() {
    if (!ended) {
      end(1)
      print('Codex connection failed. Check codex --version, installation and host configuration.')
    }
  }
  child.on('error', failure)
  child.stdin.on('error', failure)
  child.on('close', failure)
  function send(packet) {
    child.stdin.write(JSON.stringify(packet) + '\n')
  }
  function call(method, params, then) {
    waiting.set(++serial, { method, then })
    send({ id: serial, method, params })
  }
  function pump() {
    if (!thread || busy || ended) return
    if (!queue.length) {
      if (prompt.closed) end()
      return
    }
    busy = true
    const text = queue.shift()
    call('turn/start', { threadId: thread, input: [{ type: 'text', text, text_elements: [] }] })
    focus()
  }
  prompt.on('SIGINT', () => {
    if (panel) close()
    else if (busy) print('Working · /tokko for status · /quit! to disconnect')
    else end()
  })
  prompt.on('close', () => {
    if (!busy && !queue.length) end()
  })
  prompt.on('line', (raw) => {
    const line = raw.trim()
    if (line === '/quit!' || (line === '/exit' && !busy)) return end()
    if (line === '/close') return close()
    if (panel && ['/next', '/prev'].includes(line)) {
      scroll += (line === '/next' ? 1 : -1) * Math.max(3, (stdout.rows || 24) - 4)
      return show(panel, false)
    }
    if (line.startsWith('/')) {
      const [head, cmd = 'report', arg, ...extra] = line.split(/\s+/)
      if (head !== '/tokko') return print('Local commands · /tokko help · /close · /exit when idle')
      if (cmd === 'budget' && arg && !extra.length) {
        try {
          budget = arg === 'off' ? undefined : amount(arg)
        } catch {
          return print('Use /tokko budget 200k or /tokko budget off')
        }
        return show('report')
      }
      if (!commands.includes(cmd) || (arg && arg !== '--redact') || extra.length)
        return print('Use /tokko help')
      hide = !!options.redact || arg === '--redact'
      return show(cmd === 'report' && line !== '/tokko' ? 'detail' : cmd)
    }
    if (!line) return focus()
    if (panel) close()
    queue.push(line)
    if (busy) print('Queued locally · ' + queue.length)
    pump()
  })
  lines.on('line', (raw) => {
    if (ended) return
    let packet
    try {
      packet = JSON.parse(raw)
    } catch {
      return failure()
    }
    const { method, params: p = {}, id, result, error } = packet
    if (!method) {
      const job = waiting.get(id)
      waiting.delete(id)
      if (error && job?.method === 'turn/start') {
        busy = false
        output('Turn rejected. Check Codex login, model and permissions.')
        return pump()
      }
      if (error) return failure()
      return job?.then?.(result)
    }
    if (id != null) {
      if (method.endsWith('/requestApproval') && !method.includes('/permissions/'))
        return send({ id, result: { decision: 'decline' } })
      return send({ id, error: { code: -32601, message: 'Unsupported in this client' } })
    }
    if (!thread || p.threadId !== thread) return
    const time = new Date().toISOString()
    if (method === 'turn/started') events.push({ type: 'prompt', time })
    if (method === 'turn/plan/updated') events.push({ type: 'appPlan', tasks: p.plan, time })
    if (method === 'thread/tokenUsage/updated') events.push({ type: 'appUsage', ...p.tokenUsage, time })
    if (tty && method === 'item/agentMessage/delta' && typeof p.delta === 'string') {
      stream = (stream + p.delta).slice(-512)
      if (!panel && !prompt.line) focus()
    }
    if (method === 'item/started' && ['commandExecution', 'fileChange'].includes(p.item?.type))
      output(p.item.type === 'commandExecution' ? 'Running command…' : 'Editing files…')
    if (method === 'item/completed') {
      if (p.item?.type === 'agentMessage') {
        stream = ''
        const text = typeof p.item.text === 'string' ? p.item.text : ''
        output(
          text
            .slice(0, 100000)
            .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (c) => (c === '\n' ? '\n' : ' ')) +
            (text.length > 100000 ? '\nOutput clipped. See the host transcript.' : ''),
        )
        if (p.item.text?.startsWith('TOKKO '))
          events.push({ type: 'appMessage', text: p.item.text, time })
      }
      if (p.item?.type === 'commandExecution') output('Command ' + clean(p.item.status))
      if (p.item?.type === 'contextCompaction') events.push({ type: 'compact', time })
    }
    if (method === 'turn/completed') {
      stream = ''
      busy = false
      output('Turn ' + clean(p.turn.status))
      pump()
    }
  })
  call('initialize', { clientInfo: { name: 'tokko', version: '0.1.2' } }, () => {
    send({ method: 'initialized', params: {} })
    call('thread/start', { cwd: process.cwd() }, (r) => {
      thread = r.thread.id
      events.push({ type: 'model', model: r.model })
      print('Tokko · Codex App Server · /tokko help · /exit')
      pump()
    })
  })
}
