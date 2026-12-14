import { clean } from './common.js'

const numbers = new Intl.NumberFormat('en-US')
const fmt = (n) => (Number.isFinite(n) ? numbers.format(n) : '?')
const signs = {
  pending: ['○', 'o'],
  active: ['›', '>'],
  blocked: ['!', '!'],
  done: ['✓', 'x'],
  paused: ['Ⅱ', '|'],
  removed: ['−', '-'],
}

// Combining marks have no advance. Use two columns for common wide glyphs.
function cells(ch) {
  if (/\p{Mark}/u.test(ch)) return 0
  return /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff01-\uff60\u{20000}-\u{3ffff}]|\p{Emoji_Presentation}/u.test(
    ch,
  )
    ? 2
    : 1
}
const measure = (s) => Array.from(s).reduce((n, ch) => n + cells(ch), 0)
function clip(text, size, suffix) {
  if (measure(text) <= size) return text
  let room = size - suffix.length,
    out = ''
  for (const ch of text) {
    room -= cells(ch)
    if (room < 0) break
    out += ch
  }
  return out + suffix
}

function date(value) {
  if (value == null) return ''
  const d = new Date(value)
  return Number.isFinite(d.getTime()) ? d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : ''
}

function taskRows(tasks) {
  const map = new Map(tasks.map((t) => [t.id, t]))
  const children = new Map()
  for (const task of tasks) {
    const parent = map.get(task.parent)
    if (!parent) continue
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent).push(task)
  }
  const rows = [],
    seen = new Set()
  // Walk explicitly so malformed cycles and long parent chains stay finite.
  for (const root of [...tasks.filter((t) => !map.has(t.parent)), ...tasks]) {
    const stack = [[root, 0]]
    while (stack.length) {
      const [task, depth] = stack.pop()
      if (seen.has(task)) continue
      seen.add(task)
      rows.push({ task, depth })
      const group = children.get(task) || []
      for (let i = group.length - 1; i >= 0; i--) stack.push([group[i], depth + 1])
    }
  }
  return rows
}

export function render(result, options = {}) {
  // Redaction is applied by the ledger before any render path.
  if (options.json)
    return JSON.stringify(result, (_, value) =>
      typeof value === 'string' ? clean(value, value.length) : value,
    )

  const { command = 'report', markdown = false, ascii = false } = options
  const color =
    options.color && !markdown && typeof process !== 'undefined' && process.env.NO_COLOR == null
  const width = markdown ? 2200 : Math.max(20, Math.min(options.width || 76, 100))
  const {
    sessions = [],
    planned,
    added,
    requestOnly,
    unassigned,
    total,
    count,
    done,
    context = {},
  } = result
  const dot = ascii ? ' | ' : '  ·  '
  const lines = []
  const fit = (s, n) => clip(s, n, ascii ? '~' : '…')
  const tint = (s, code) => (color && code ? '\x1b[' + code + 'm' + s + '\x1b[0m' : s)
  function line(left = '', right = '', code) {
    if (right && measure(left + '  ' + right) <= width) {
      const columns = Math.min(width, markdown ? 76 : width)
      lines.push(tint(left + ' '.repeat(Math.max(2, columns - measure(left + right))) + right, code))
    } else {
      for (const text of right ? [left, right] : [left]) {
        let buf = '',
          size = 0
        for (const ch of text) {
          if (size + cells(ch) > width) {
            lines.push(tint(buf, code))
            buf = '  '
            size = 2
          }
          buf += ch
          size += cells(ch)
        }
        lines.push(tint(buf, code))
      }
    }
  }
  function section(text, right = '') {
    line()
    line(text, right, '1;36')
  }

  if (command === 'help')
    return [
      'TOKKO  /tokko refreshes this session',
      '/tokko tasks | scope | tokens | context | history | agents',
      '/tokko report [--redact]   detailed session report',
      '/tokko budget 200k | off   advisory for this session',
      '/close dismisses /next and /prev scroll',
      'Use the shell for project history and redacted exports.',
    ].join('\n')

  const active = sessions.flatMap((s) => s.tasks || []).filter((t) => t.status === 'active')
  const label =
    command === 'demo'
      ? 'Demo'
      : sessions.length === 1
        ? clean(sessions[0].host) + (sessions[0].busy ? ' / working' : ' / session')
        : sessions.length + ' sessions'
  line('TOKKO  ' + label, fmt(total) + ' tokens', '1;36')
  if (active.length === 1) {
    const tokens = fmt(active[0].total)
    line('Now  ' + fit(clean(active[0].title), Math.max(8, width - 7 - tokens.length)), tokens, '1')
  } else if (active.length) line('Now  ' + active.length + ' active tasks')
  if (count) line('Progress', fmt(done) + ' of ' + fmt(count) + ' done')
  const share = total ? ((added / total) * 100).toFixed(1) : '0.0'
  line('Planned  ' + fmt(planned), 'Added  ' + fmt(added) + ' (' + share + '%)', added ? '33' : '')
  line('Request-only  ' + fmt(requestOnly), 'Unassigned  ' + fmt(unassigned))
  const current = context || {}
  let ratio = ''
  if (current.window && current.input != null) {
    const pct = (current.input * 100) / current.window
    const n = Math.min(10, Math.round(pct / 10))
    const bar = (ascii ? '#' : '█').repeat(n) + (ascii ? '-' : '░').repeat(10 - n)
    ratio = '  ~' + pct.toFixed(1) + '%' + (width >= 68 ? '  ' + bar : '')
  }
  line('Latest input', fmt(current.input) + ' / ' + fmt(current.window) + ratio)
  line(
    current.input == null && !total
      ? 'Waiting for usage'
      : 'Updated  ' + (date(current.time) || 'time unavailable'),
  )
  if (options.budget != null || options.addedBudget != null) {
    const caps = []
    if (options.budget != null) caps.push('total ' + fmt(options.budget))
    if (options.addedBudget != null) caps.push('added ' + fmt(options.addedBudget))
    line('Advisory limit', caps.join(dot))
  }
  for (const alert of result.alerts || []) line('! ' + clean(alert), '', '1;33')
  for (const warning of result.warnings || []) line('! ' + clean(warning), '', '33')

  const full = command === 'detail' || markdown
  const expanded = full || ['tasks', 'demo', 'scope'].includes(command)
  if (expanded) {
    const peaks = width >= 48 && command !== 'scope'
    section(command === 'scope' ? 'Scope' : 'Tasks', peaks ? 'TOKENS   PEAK INPUT' : 'TOKENS')
    for (const s of sessions) {
      const tasks = s.tasks || []
      if (sessions.length > 1) line(clean(s.host) + '  ' + clean(s.id), fmt(s.total), '1')
      const baseline = clean(s.baseline) || 'none'
      line('Baseline  ' + (ascii ? baseline.replaceAll('·', '/') : baseline))
      const byId = new Map(tasks.map((t) => [t.id, clean(t.title)]))
      for (const added of [false, true]) {
        const group = tasks.filter((t) => Boolean(t.added) === added)
        if (!group.length) continue
        line(added ? '+ Added after the plan' : 'Original plan', '', added ? '33' : '1')
        for (const { task: t, depth } of taskRows(group)) {
          const indent = '  '.repeat(Math.min(5, depth))
          const status = clean(t.status)
          const icon = signs[status]?.[Number(Boolean(ascii))] ?? '?'
          const right = fmt(t.total) + (peaks ? '  ' + fmt(t.peak).padStart(10) : '')
          const title = indent + icon + ' ' + clean(t.title)
          line(
            fit(title, Math.max(12, width - right.length - 2)),
            right,
            status === 'active' ? '1;36' : '',
          )
          const notes = []
          if (t.originalTitle && t.originalTitle !== t.title)
            notes.push('Originally ' + clean(t.originalTitle))
          if (t.parent != null && !depth)
            notes.push('Parent ' + (byId.get(t.parent) || clean(t.parent) || '?'))
          if (t.dependencies?.length)
            notes.push(
              'Needs ' + t.dependencies.map((id) => byId.get(id) || clean(id) || '?').join(', '),
            )
          if (
            t.history?.length > 1 &&
            (command === 'scope' ||
              full ||
              t.history.includes('removed') ||
              t.history.slice(0, -1).includes('done'))
          )
            notes.push(t.history.map((v) => clean(v)).join(' > '))
          if (command !== 'demo' && t.evidence) notes.push(clean(t.evidence))
          if (notes.length) line(indent + '  ' + notes.join(dot))
        }
      }
      if (s.requests?.length) {
        line('Requests', '', '1')
        for (const q of s.requests) line(clean(q.title), fmt(q.total))
      }
    }
    line(
      Object.entries(signs)
        .map(([s, v]) => v[ascii ? 1 : 0] + ' ' + s)
        .join('  '),
    )
    line('Estimated attribution. Each row counts direct usage once.')
  }
  if (full || command === 'tokens') {
    const u = result.usage || {}
    section('Processed tokens', fmt(total))
    line('Input including cache', fmt(u.input))
    line('  Cache read', fmt(u.read))
    line('  Cache write', fmt(u.write))
    line('Output including reasoning', fmt(u.output))
    line('  Reasoning', fmt(u.reasoning))
    for (const m of result.models || []) line('Model  ' + (clean(m.model) || '?'), fmt(m.total))
  }
  if (full || ['context', 'history', 'agents'].includes(command)) {
    section(
      command === 'agents'
        ? 'Observed agents'
        : command === 'context'
          ? 'Context estimates'
          : 'Session history',
    )
    for (const s of sessions) {
      line(clean(s.host) + '  ' + clean(s.id), fmt(s.total) + ' tokens', '1')
      if (s.parentId) line('Parent  ' + clean(s.parentId))
      if (s.cwd) line('Project  ' + clean(s.cwd))
      if (date(s.mtime)) line('Modified  ' + date(s.mtime))
      line(
        'Latest input  ' + fmt(s.context?.input) + ' / ' + fmt(s.context?.window),
        fmt(s.compactions) + (s.compactions === 1 ? ' compaction' : ' compactions'),
      )
      if (s.tools)
        line('Tools  ' + fmt(s.tools.calls) + ' calls', fmt(s.tools.bytes) + ' observed bytes')
    }
    if (command === 'context' || full)
      line('Input approximates window use. Tool bytes do not measure retained tokens.')
  }
  if (!expanded && command === 'report')
    line(
      'Task attribution is estimated.' + (sessions.length > 1 ? ' Latest input is one request.' : ''),
    )
  const out = lines.join('\n')
  if (!markdown) return out
  // A longer fence than any possible closing run keeps untrusted Markdown inert.
  const fence = '~'.repeat((out.match(/~{3,}/g) || []).reduce((n, v) => Math.max(n, v.length + 1), 3))
  return (
    '## Tokko ' +
    (options.redact ? '(redacted)' : '(local data, review before sharing)') +
    '\n\n' +
    fence +
    'text\n' +
    out +
    '\n' +
    fence
  )
}
