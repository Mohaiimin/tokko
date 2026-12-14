import { clean } from './common.js'
const key = (t) => clean(t).toLowerCase()
const state = (s) =>
  ({
    in_progress: 'active',
    inProgress: 'active',
    completed: 'done',
    deleted: 'removed',
    reopened: 'active',
    not_started: 'pending',
  })[s] ?? s
export function checklist(md) {
  const tasks = [],
    stack = []
  for (const line of md.split(/\r?\n/)) {
    const m = /^(\s*)[-*+] \[([xX ])\]\s+(.+)$/.exec(line)
    if (!m) continue
    while (stack.length && stack.at(-1).depth >= m[1].length) stack.pop()
    const title = clean(m[3])
    tasks.push({ title, status: m[2] === ' ' ? 'pending' : 'done', parent: stack.at(-1)?.title })
    stack.push({ title, depth: m[1].length })
  }
  if (!tasks.length) throw Error('Plan needs Markdown checklist items.')
  return tasks
}
export class Board {
  constructor(md, warn) {
    this.warn = warn
    this.tasks = []
    this.ids = new Map()
    this.baseline = 'No plan'
    this.fixed = md != null
    if (this.fixed) this.apply(checklist(md), 'Markdown checklist')
  }
  apply(rows, source = 'Host plan', partial = false) {
    const seen = new Set(),
      before = this.tasks.length
    for (const r of rows) {
      const name = clean(r.title),
        id = r.id != null ? clean(String(r.id)) : ''
      let t = id ? this.ids.get(id) : null
      if (!t && name) {
        const matches = this.tasks.filter((x) => key(x.title) === key(name) && (!id || !x.native))
        t = matches.find((x) => !seen.has(x))
        if (matches.length > 1 || (!t && matches.length))
          this.warn('Duplicate titles matched in occurrence order.')
      }
      if (!t) {
        if (!name) {
          this.warn('Missing task identity or earlier creation.')
          continue
        }
        t = {
          id: 'T' + (this.tasks.length + 1),
          title: name,
          originalTitle: name,
          added: before > 0,
          history: [],
          dependencies: [],
          evidence: source,
          total: 0,
          peak: null,
        }
        this.tasks.push(t)
      }
      if (id) {
        this.ids.set(id, t)
        t.native = id
      }
      if (name) t.title = name
      if (r.parent) t.parent = clean(String(r.parent))
      t.dependencies = [
        ...new Set([...t.dependencies, ...(r.dependencies ?? []).map((d) => clean(String(d)))]),
      ]
      let status = state(r.status ?? t.status ?? 'pending')
      if (!['active', 'done', 'paused', 'blocked', 'pending', 'removed'].includes(status)) {
        this.warn('Unknown task status.')
        status = 'pending'
      }
      if (status !== t.status) {
        if (['done', 'removed'].includes(t.status) && !['done', 'removed'].includes(status))
          t.history.push('reopened')
        t.history.push(status)
        t.status = status
      }
      seen.add(t)
    }
    if (!before && this.tasks.length) this.baseline = source + (this.fixed ? '' : ' · observed')
    if (!partial)
      for (const t of this.tasks)
        if (!seen.has(t) && t.status !== 'removed' && (!this.fixed || t.observed)) {
          if (!t.native && this.tasks.length > before)
            this.warn('Possible rename treated as removal and addition.')
          t.status = 'removed'
          t.history.push('removed')
        }
    if (source !== 'Markdown checklist') for (const t of seen) t.observed = true
  }
  current() {
    const active = this.tasks.filter((t) => t.status === 'active')
    if (active.length > 1) this.warn('Concurrent active tasks. Ambiguous usage left unassigned.')
    return active.length === 1 ? active[0] : null
  }
  finish(redact) {
    const resolve = (x) =>
      this.ids.get(x)?.id ?? this.tasks.find((t) => key(t.title) === key(x))?.id ?? (redact ? '?' : x)
    return this.tasks.map(({ native, observed, ...t }, i) => ({
      ...t,
      parent: t.parent && resolve(t.parent),
      dependencies: t.dependencies.map(resolve),
      ...(redact ? { title: 'Task ' + (i + 1), originalTitle: undefined } : {}),
    }))
  }
}
