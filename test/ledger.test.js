import test from 'node:test'
import assert from 'node:assert/strict'
import { snapshot } from '../src/ledger.js'
import { normalize } from '../src/adapters.js'
import { Sources } from '../src/files.js'
import { render } from '../src/render.js'
const run = (events, o = {}, host = 'codex') =>
  snapshot([{ host, id: 'PRIVATE', cwd: '/PRIVATE', events }], o)
const bill = (input, output = 0) => ({ input, output })
const use = (id, n, c) => ({
  type: 'usage',
  id,
  usage: bill(n),
  counter: c == null ? undefined : bill(c),
})
const task = (title, status = 'active', id) => ({ title, status, id })
const plan = (...tasks) => ({ type: 'plan', tasks })
const a = task('A'),
  b = task('B'),
  off = task('A', 'done')
const asClaude = (r) => normalize(r, 'claude')
const assistant = (content, id, usage) =>
  asClaude({ type: 'assistant', message: { content, id, usage } })
test('settings demo reconciles with the same parser, parent totals and budget', async () => {
  const { sessions } = await new Sources({
    files: ['fixtures/settings.jsonl', 'fixtures/settings.jsonl'],
  }).poll()
  const r = snapshot(sessions, { addedBudget: 15000, window: 100 })
  assert.deepEqual(
    [r.total, r.planned, r.added, r.unassigned, r.requestOnly, r.count, r.done, r.overBudget],
    [60000, 40200, 15800, 4000, 0, 5, 2, true],
  )
  assert.equal(r.context.window, 128000)
  assert.deepEqual(
    r.sessions[0].tasks.map((t) => t.peak),
    [8100, 9600, null, 10200, 2800],
  )
})
test('Codex dual representation, cache subsets, model change, compaction', () => {
  const u = { input_tokens: 99, cached_input_tokens: 88, output_tokens: 11, reasoning_output_tokens: 6 }
  const rows = [
    { type: 'turn_context', payload: { model: 'one' } },
    { type: 'token_usage_record', payload: { response_id: 'x', thread_token_usage: u, usage: u } },
    ...Array(2).fill({
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: { total_token_usage: u, last_token_usage: u, model_context_window: 1000 },
      },
    }),
    { type: 'compacted' },
    { type: 'turn_context', payload: { model: 'two' } },
    {
      type: 'token_usage_record',
      payload: { response_id: 'y', usage: { input_tokens: 9, output_tokens: 1 } },
    },
  ]
  const r = run(rows.flatMap((x) => normalize(x, 'codex')))
  assert.deepEqual(
    [
      r.total,
      r.usage.read,
      r.usage.reasoning,
      r.context.input,
      r.context.window,
      r.sessions[0].compactions,
    ],
    [120, 88, 6, 9, 1000, 1],
  )
  assert.deepEqual(
    r.models.map((m) => m.total),
    [110, 10],
  )
})
test('correction, missing cumulative before echo, initial gap and reset', () => {
  assert.equal(run([use('a', 10, 10), use('a', 20, 20), use('b', 20, 40)]).total, 40)
  assert.equal(run([use('a', 10), use(null, 10, 10)]).total, 10)
  const r = run([plan(a), use('a', 10, 100), use('b', 20, 120), use('c', 5, 5)])
  assert.deepEqual([r.total, r.planned, r.unassigned], [125, 35, 90])
  assert.equal(r.warnings.length, 2)
})
test('Claude disjoint cache, corrected blocks retain their first owner', () => {
  const u = {
    input_tokens: 3,
    cache_read_input_tokens: 9,
    cache_creation_input_tokens: 1,
    output_tokens: 4,
  }
  const r = run(
    [
      plan(a),
      ...assistant([], 'x', u),
      plan(off, b),
      ...assistant([], 'x', { ...u, output_tokens: 7 }),
    ],
    {},
    'claude',
  )
  assert.deepEqual([r.total, r.planned, r.added, r.usage.input], [20, 20, 0, 13])
})
test('real TaskCreate result shape, TaskUpdate stable rename and dependency', () => {
  const tool = (name, input) => assistant([{ type: 'tool_use', name, id: 'k', input }])
  const events = [
    ...tool('TaskCreate', { subject: 'A' }),
    ...asClaude({
      type: 'user',
      toolUseResult: { task: { id: '1' } },
      message: { content: [{ type: 'tool_result', tool_use_id: 'k' }] },
    }),
    ...tool('TaskUpdate', { taskId: '1', status: 'in_progress', subject: 'B', addBlockedBy: ['2'] }),
    use('x', 3),
  ]
  const r = run(events, {}, 'claude'),
    t = r.sessions[0].tasks[0]
  assert.deepEqual([t.originalTitle, t.title, t.dependencies, t.total], ['A', 'B', ['2'], 3])
})
test('reorder, removal, reopen and completion preserve discovered identity', () => {
  const c = task('C', 'pending'),
    d = task('D')
  const r = run([
    plan(off, b, c),
    plan(off, c, task('B', 'done'), d),
    use('1', 10),
    plan(d, c, off),
    plan(c, off),
    plan(off, c, d),
    use('2', 8),
    plan(task('D', 'done'), off, c),
  ])
  const t = r.sessions[0].tasks[3]
  assert.deepEqual(
    [r.added, r.count, r.done, t.status, t.added, t.history.includes('reopened')],
    [18, 3, 2, 'done', true, true],
  )
})
test('ambiguous work and plan-emitting request avoid assigning to new task', () => {
  const r = run([
    plan(a),
    { ...plan(off, b), switching: true },
    use('x', 12),
    use('y', 8),
    plan(a, b),
    use('z', 5),
  ])
  assert.deepEqual([r.planned, r.added, r.unassigned], [12, 8, 5])
})
test('only standalone assistant markers, no user or tool instructions', () => {
  const text = 'TOKKO [>] PRIVATE'
  const events = [
    ...asClaude({ type: 'user', message: { content: text } }),
    ...assistant('Example\n' + text),
    ...asClaude({ type: 'user', message: { content: [{ type: 'tool_result', content: text }] } }),
    use('x', 9),
  ]
  assert.equal(run(events).requestOnly, 9)
  assert.equal(run([...assistant(text), use('y', 5)], {}, 'claude').planned, 5)
  assert.deepEqual(asClaude({ type: 'user', message: { content: '/tokko tasks' } }), [])
})
test('separate sessions, child echo, redacted dependency, request and model', () => {
  const parent = {
    host: 'claude',
    id: 'PRIVATE',
    events: [
      plan({ ...task('PRIVATE'), dependencies: ['PRIVATE'] }),
      { ...use('a', 5), model: 'PRIVATE' },
    ],
  }
  const r = snapshot([{ ...parent, parentId: parent.id, id: 'PRIVATE2' }, parent], { redact: true })
  assert.equal(r.total, 5)
  for (const o of [{ json: true }, { markdown: true }, { command: 'detail' }])
    assert.doesNotMatch(render(r, o), /PRIVATE/)
})
test('fixed checklist baseline has hierarchy with direct usage only', () => {
  const r = run([plan(task('B')), use('x', 4)], { plan: '- [ ] A\n  - [ ] B' })
  assert.equal(r.sessions[0].tasks[1].parent, 'T1')
  assert.equal(r.planned, 4)
})
test('a Codex marker takes effect after its generating request', () => {
  const r = run([{ type: 'appMessage', text: 'TOKKO [>] Test' }, use('1', 20), use('2', 25)])
  assert.deepEqual([r.planned, r.unassigned], [25, 20])
})
test('auxiliary usage does not become task or context', () => {
  const r = run([plan(a), use('x', 100), { ...use('aux', 50), overhead: true }], {}, 'omp')
  assert.deepEqual([r.planned, r.unassigned, r.context.input], [100, 50, 100])
})

test('a repeated cumulative value in another segment cannot steal a response ID', () => {
  const events = [
    use('first', 10, 10), use(null, 10, 10), use('next', 20, 30),
    use('after-reset', 10, 10), use(null, 10, 10)
  ]
  assert.equal(run(events).total, 40)
})
