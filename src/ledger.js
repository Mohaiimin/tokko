import { Board } from './tasks.js'
import { appEvent } from './adapters.js'
import { clean } from './common.js'
const fields = ['input', 'output', 'read', 'write', 'reasoning']
const sum = (u) => (u?.input ?? 0) + (u?.output ?? 0)
const blanks = () => ({ input: null, output: null, read: null, write: null, reasoning: null })
const diff = (a, b) =>
  Object.fromEntries(fields.map((k) => [k, a?.[k] == null ? null : Math.max(0, a[k] - (b?.[k] ?? 0))]))
function add(a, b) {
  for (const k of fields) if (b[k] != null) a[k] = (a[k] ?? 0) + b[k]
}
// Retain the owner of the first block even when a final block corrects usage.
function replay(s, o, warn, globalIds, index) {
  const board = new Board(o.plan, warn),
    tools = { calls: 0, bytes: 0 }
  const rows = [],
    ids = new Map(),
    pending = new Map(),
    results = new Map(),
    mirrors = new Map()
  const events = s.events.flatMap(appEvent)
  for (const e of events) {
    if (e.type === 'toolResult' && e.key) results.set(e.key, e)
    if (e.type === 'usage' && e.id && e.counter) {
      // Two reset segments can land on the same total. In that case only
      // consecutive equal readings are safe to treat as anonymous echoes.
      const total = sum(e.counter)
      if (!mirrors.has(total)) mirrors.set(total, e.id)
      else if (mirrors.get(total) !== e.id) mirrors.set(total, null)
    }
  }
  const requests = []
  let current,
    previous,
    anchor,
    lastId,
    unmirrored,
    model,
    compactions = 0,
    window = o.window ?? null
  if (s.forkedFrom) warn('Fork detected. Shared history without response IDs may overlap.')
  for (const e of events) {
    switch (e.type) {
      case 'warning':
        warn(e.message)
        break
      case 'model':
        model = e.model
        break
      case 'compact':
        compactions++
        break
      case 'prompt':
        if (current && current === requests.at(-1) && !current.used) requests.pop()
        current = {
          title:
            !o.redact && o.titles && e.title ? clean(e.title, 64) : 'Request ' + (requests.length + 1),
          total: 0,
        }
        requests.push(current)
        break
      case 'tool':
        tools.calls++
        break
      case 'toolResult':
        tools.bytes += e.bytes || 0
        if (pending.has(e.key)) {
          const t = pending.get(e.key)
          if (e.id && !e.failed) board.apply([{ ...t, id: e.id }], 'TaskCreate · first creation', true)
          else warn('Task creation failed or ID missing.')
          pending.delete(e.key)
        }
        break
      case 'TaskCreate':
        if (e.task.id) board.apply([e.task], 'TaskCreate', true)
        else pending.set(e.key, e.task)
        break
      case 'TaskUpdate':
        if (results.get(e.key)?.failed) warn('Failed task update ignored.')
        else board.apply([e.task], 'TaskUpdate', true)
        break
      case 'plan':
        if (
          (e.switching || (s.host === 'codex' && e.source === 'assistant markers')) &&
          anchor === undefined
        )
          anchor = board.current()
        board.apply(e.tasks, e.source)
        break
      case 'usage': {
        window = e.window || window
        const id = e.id || (e.counter && mirrors.get(sum(e.counter)))
        if (id && ids.has(id)) {
          if (e.id && e.usage) {
            const prior = ids.get(id)
            if (id === lastId && e.counter) previous = e.counter
            prior.usage = e.usage
          }
          break
        }
        let u = e.usage
        if (e.counter && unmirrored) {
          const echo = !e.id && u && u.input === unmirrored.input && u.output === unmirrored.output
          if (echo) {
            const gap = diff(diff(e.counter, previous), unmirrored)
            if (sum(gap)) {
              rows.push({ usage: gap, gap: true })
              warn('Unobserved usage kept unassigned.')
            }
            previous = e.counter
            unmirrored = null
            break
          }
          previous = Object.fromEntries(
            fields.map((k) => [k, (previous?.[k] ?? 0) + (unmirrored[k] ?? 0)]),
          )
          unmirrored = null
        }
        if (e.counter) {
          if (previous && sum(previous) === sum(e.counter)) {
            if (e.id && !ids.has(e.id) && lastId && lastId !== e.id)
              warn('Distinct responses share a counter. Inspect for missing or reset usage.')
            break
          }
          if (previous && sum(previous) > sum(e.counter)) {
            warn('Cumulative usage reset. Earlier observations retained.')
            previous = undefined
          }
          const delta = diff(e.counter, previous)
          previous = e.counter
          if (sum(delta) > sum(u)) {
            const gap = diff(delta, u)
            if (sum(gap) !== sum(delta) - sum(u)) {
              warn('Inconsistent counter details. Using observed counter delta.')
              u = null
            }
            rows.push({ usage: u ? gap : delta, gap: true })
            warn('Unobserved usage kept unassigned.')
          } else if (sum(delta) < sum(u)) {
            warn('Last request exceeds counter change. Difference unassigned.')
            rows.push({ usage: delta, gap: true })
            u = null
          }
        }
        if (!u) {
          if (!e.counter) warn('Usage unavailable for a record.')
          break
        }
        const owner = anchor === undefined ? board.current() : anchor
        anchor = undefined
        if (!current && !board.tasks.length) {
          current = { title: 'Request ' + (requests.length + 1), total: 0 }
          requests.push(current)
        }
        if (current) current.used = true
        if (!e.counter && s.host === 'codex') {
          unmirrored ??= blanks()
          add(unmirrored, u)
        }
        lastId = id
        const row = {
          gap: e.overhead === true,
          owner,
          request: current,
          usage: u,
          model: clean(e.model || model) || 'unknown',
          time: e.time,
          id,
        }
        rows.push(row)
        if (id) ids.set(id, row)
        break
      }
    }
  }
  if (pending.size) warn('Waiting for a task creation result.')
  const usage = blanks(),
    models = new Map()
  let context = { input: null, window, time: null },
    unassigned = 0,
    requestOnly = 0
  for (const row of rows) {
    if (row.id && ['codex', 'claude'].includes(s.host)) {
      const key = s.host + ':' + row.id
      if (globalIds.has(key)) {
        warn('Repeated response across sessions counted once.')
        continue
      }
      globalIds.add(key)
    }
    const n = sum(row.usage)
    add(usage, row.usage)
    const name = o.redact ? 'hidden' : row.model || 'unknown'
    models.set(name, (models.get(name) || 0) + n)
    if (!row.gap)
      context = {
        input: row.usage.input ?? null,
        window,
        time: Number.isFinite(Date.parse(row.time)) ? new Date(row.time).toISOString() : null,
      }
    if (row.owner && !row.gap) {
      row.owner.usage ??= blanks()
      add(row.owner.usage, row.usage)
      row.owner.total += n
      if (row.usage.input != null) row.owner.peak = Math.max(row.owner.peak ?? 0, row.usage.input)
    } else if (!row.gap && row.request && !board.tasks.length) {
      row.request.total += n
      requestOnly += n
    } else unassigned += n
  }
  const tasks = board.finish(o.redact)
  return {
    host: s.host,
    id: o.redact ? 'Session ' + (index + 1) : clean(s.id),
    cwd: o.redact ? undefined : clean(s.cwd),
    parentId: s.parentId ? (o.redact ? 'hidden' : clean(s.parentId)) : undefined,
    mtime: s.mtime,
    busy: s.busy,
    baseline: board.baseline,
    compactions,
    tools,
    context,
    total: sum(usage),
    usage,
    models: [...models].map(([model, total]) => ({ model, total })),
    tasks,
    requests: tasks.length ? [] : requests.map(({ title, total }) => ({ title, total })),
    unassigned,
    requestOnly,
  }
}

export function snapshot(input, o = {}) {
  const warnings = new Set(o.warnings),
    seen = new Set(),
    models = new Map(),
    usage = blanks()
  const sessions = [...input]
    .sort((a, b) => Number(!!a.parentId) - Number(!!b.parentId))
    .map((s, i) => replay(s, o, (x) => warnings.add(x), seen, i))
  let planned = 0,
    added = 0,
    unassigned = 0,
    requestOnly = 0,
    count = 0,
    done = 0,
    context
  for (const s of sessions) {
    add(usage, s.usage)
    if (!context || (s.context.time || '') > (context.time || '')) context = s.context
    unassigned += s.unassigned
    requestOnly += s.requestOnly
    for (const m of s.models) models.set(m.model, (models.get(m.model) || 0) + m.total)
    for (const t of s.tasks) {
      if (t.added) added += t.total
      else planned += t.total
      if (t.status !== 'removed') count++
      if (t.status === 'done') done++
    }
  }
  const total = sum(usage),
    alerts = []
  if (!Number.isSafeInteger(total) || total !== planned + added + unassigned + requestOnly)
    throw Error('Cannot reconcile usage safely.')
  if (total > o.budget) alerts.push('Total exceeds ' + o.budget + ' tokens')
  if (added > o.addedBudget) alerts.push('Added work exceeds ' + o.addedBudget + ' tokens')
  return {
    total,
    planned,
    added,
    addedShare: total ? (100 * added) / total : 0,
    requestOnly,
    unassigned,
    count,
    done,
    usage,
    models: [...models].map(([model, total]) => ({ model, total })),
    context: context ?? {},
    sessions,
    attribution: 'Estimated from recorded task changes',
    warnings: [...warnings],
    alerts,
    overBudget: !!alerts.length,
  }
}
