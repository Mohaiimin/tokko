import { clean } from './common.js'
import { normalizeExtra } from '../integrations/secondary/adapter.js'
const n = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : null)
const list = (x) => (Array.isArray(x) ? x : [])
const warn = (message) => ({ type: 'warning', message })
function usage(u, claude = false) {
  if (!u) return
  const read = n(claude ? u.cache_read_input_tokens : (u.cached_input_tokens ?? u.cachedInputTokens))
  const write = n(
    claude ? u.cache_creation_input_tokens : (u.cache_write_input_tokens ?? u.cacheWriteInputTokens),
  )
  const raw = n(u.input_tokens ?? u.inputTokens),
    output = n(u.output_tokens ?? u.outputTokens)
  if (raw === null && output === null) return
  return {
    input: raw === null ? null : raw + (claude ? read + write : 0),
    output,
    read,
    write,
    reasoning: n(
      u.reasoning_output_tokens ?? u.reasoningOutputTokens ?? u.output_tokens_details?.thinking_tokens,
    ),
  }
}
function plan(rows, source, switching = false) {
  if (!Array.isArray(rows)) return warn('Unreadable plan.')
  return {
    type: 'plan',
    source,
    switching,
    tasks: rows.map((t) => ({
      id: t.id,
      title: clean(t.step ?? t.content ?? t.title),
      status: t.status,
      parent: t.parentId,
      dependencies: list(t.blockedBy ?? t.dependencies),
    })),
  }
}
function marker(text) {
  if (typeof text !== 'string' || !text.startsWith('TOKKO ')) return []
  const lines = text
    .trimEnd()
    .split(/\r?\n/)
    .map((l) => /^TOKKO \[([x> ])\] (\S.*)$/.exec(l))
  if (!lines.every(Boolean)) return []
  return [
    plan(
      lines.map(([, s, title]) => ({ title, status: { x: 'done', '>': 'active', ' ': 'pending' }[s] })),
      'assistant markers',
    ),
  ]
}
function prompt(text, o) {
  if (!text || /^\s*\/tokko(?:\s|$)/i.test(text)) return []
  return [{ type: 'prompt', title: o.titles ? clean(text, 64) : undefined }]
}
export function appEvent(e) {
  if (e.type === 'appPlan') return [plan(e.tasks, 'Codex plan', true)]
  if (e.type === 'appUsage')
    return [
      {
        type: 'usage',
        counter: usage(e.total),
        usage: usage(e.last),
        window: n(e.modelContextWindow),
        time: e.time,
      },
    ]
  if (e.type === 'appMessage') return marker(e.text)
  return [e]
}
function codex(r, o) {
  const p = r.payload ?? r
  if (r.type === 'turn_context') return [{ type: 'model', model: clean(p.model) }]
  if (r.type === 'compacted' || p.type === 'context_compacted') return [{ type: 'compact' }]
  if (r.type === 'token_usage_record' || p.type === 'token_usage_record') {
    const v = p.record ?? p
    return [
      {
        type: 'usage',
        id: clean(v.response_id),
        model: clean(v.model),
        usage: usage(v.usage),
        counter: usage(v.thread_token_usage),
      },
    ]
  }
  if (p.type === 'token_count' && p.info)
    return [
      {
        type: 'usage',
        usage: usage(p.info.last_token_usage),
        counter: usage(p.info.total_token_usage),
        window: n(p.info.model_context_window),
      },
    ]
  if (p.type === 'user_message') return prompt(p.message, o)
  if (p.type === 'agent_message') return marker(p.message)
  if (p.type === 'message') {
    const text = list(p.content)
      .map((b) => b.text)
      .join('\n')
    if (p.role === 'assistant') return marker(text)
    if (
      p.role === 'user' &&
      !/^<(environment_context|permissions instructions|INSTRUCTIONS)/.test(text)
    )
      return prompt(text, o)
  }
  if (p.type === 'function_call' && p.name === 'update_plan') {
    let args = p.arguments
    if (typeof args === 'string')
      try {
        args = JSON.parse(args)
      } catch {
        return [warn('Malformed update_plan.')]
      }
    return [plan(args?.plan, 'update_plan', true)]
  }
  if (p.type === 'function_call') return [{ type: 'tool' }]
  if (p.type === 'function_call_output')
    return [{ type: 'toolResult', bytes: Buffer.byteLength(JSON.stringify(p.output ?? '')) }]
  return []
}
function claude(r, o) {
  const m = r.message ?? {},
    blocks = list(m.content),
    events = []
  if (r.subtype === 'compact_boundary') return [{ type: 'compact' }]
  if (r.type === 'user') {
    for (const b of blocks)
      if (b.type === 'tool_result') {
        const id = r.toolUseResult?.task?.id ?? /^Task #(\d+) created successfully/.exec(b.content)?.[1]
        events.push({
          type: 'toolResult',
          key: b.tool_use_id,
          id,
          failed: b.is_error || r.toolUseResult?.success === false,
          bytes: Buffer.byteLength(JSON.stringify(b.content ?? '')),
        })
      }
    if (events.length || r.isMeta) return events
    return prompt(typeof m.content === 'string' ? m.content : blocks.map((b) => b.text).join(''), o)
  }
  if (r.type !== 'assistant') return []
  if (m.usage)
    events.push({
      type: 'usage',
      id: clean(m.id ?? r.requestId ?? r.requestRef),
      model: clean(m.model),
      usage: usage(m.usage, true),
      window: n(m.usage.model_context_window),
    })
  if (typeof m.content === 'string') events.push(...marker(m.content))
  if (blocks.length && blocks.every((b) => b.type === 'text'))
    events.push(...marker(blocks.map((b) => b.text).join('\n')))
  for (const b of blocks)
    if (b.type === 'tool_use') {
      const a = b.input ?? {}
      events.push({ type: 'tool' })
      if (b.name === 'TodoWrite') events.push(plan(a.todos, 'TodoWrite'))
      if (['TaskCreate', 'TaskUpdate'].includes(b.name))
        events.push({
          type: b.name,
          key: b.id,
          task: {
            id: a.taskId,
            title: clean(a.subject),
            status: a.status,
            parent: a.parentId,
            dependencies: list(a.addBlockedBy ?? a.blockedBy),
          },
        })
    }
  return events
}
export function normalize(r, host, o = {}) {
  const events =
    host === 'codex' ? codex(r, o) : host === 'claude' ? claude(r, o) : normalizeExtra(r, host, o)
  return events.map((e) => ({
    ...e,
    time:
      e.time ??
      (Number.isFinite(Date.parse(r.timestamp)) ? new Date(r.timestamp).toISOString() : undefined),
  }))
}
