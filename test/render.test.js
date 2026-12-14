import { test } from 'node:test'
import assert from 'node:assert/strict'
import { render } from '../src/render.js'

const context = { input: 10200, window: 128000, time: '2026-04-03T10:11:12Z' }
const sample = {
  total: 60000,
  planned: 40200,
  added: 15800,
  unassigned: 4000,
  requestOnly: 0,
  done: 2,
  count: 5,
  context,
  usage: { input: 50000, output: 10000, read: 400, write: 30, reasoning: 12 },
  sessions: [
    {
      host: 'codex',
      id: 'demo',
      baseline: 'Observed',
      context,
      total: 60000,
      compactions: 1,
      tasks: [
        { id: '1', title: 'Settings', status: 'done', total: 18400, peak: 8100 },
        { id: '2', title: 'Persist', parent: '1', status: 'done', total: 21800, peak: 9600 },
        { id: '3', title: 'Verify', status: 'pending', total: 0, peak: null },
        {
          id: '4',
          title: 'Migrate legacy config',
          status: 'active',
          parent: '1',
          dependencies: ['2'],
          added: true,
          total: 12600,
          peak: 10200,
        },
        {
          id: '5',
          title: 'Handle missing file',
          status: 'paused',
          added: true,
          total: 3200,
          peak: 2800,
        },
      ],
    },
  ],
}

test('compact scope highlights the current task, costs, attribution and dated occupancy', () => {
  const text = render(sample)
  for (const item of [
    '60,000 tokens',
    '2 of 5 done',
    '15,800 (26.3%)',
    'Migrate legacy config',
    '4,000',
    '~8.0%',
    '10:11:12 UTC',
  ]) {
    assert.ok(text.includes(item), item)
  }
  assert.doesNotMatch(text, /\x1b|missing file/)
  assert.match(render({ total: 0, added: 0 }), /Waiting for usage/)
})

test('every detail view reports all four categories', () => {
  for (const command of [
    'tasks',
    'demo',
    'tokens',
    'context',
    'scope',
    'history',
    'agents',
    'detail',
  ]) {
    const text = render(sample, { command })
    for (const label of ['Planned', 'Added', 'Request-only', 'Unassigned'])
      assert.ok(text.includes(label))
  }
  const tasks = render(sample, { command: 'tasks' })
  assert.match(tasks, /  ✓ Persist/)
  assert.match(tasks, /Parent Settings.*Needs Persist/)
  assert.match(tasks, /Ⅱ Handle missing file/)
  assert.match(tasks, /PEAK INPUT/)
})

test('machine-readable snapshot is stable and narrow ASCII reports retain totals', () => {
  assert.deepEqual(JSON.parse(render(sample, { color: true, json: true })), sample)
  const narrow = render(sample, { width: 30, ascii: true, command: 'detail' })
  assert.doesNotMatch(narrow, /[^\n -~]/u)
  assert.ok(narrow.split('\n').every((s) => s.length <= 30))
  assert.match(narrow, /60,000/)
})

test('Markdown cannot terminate its own code block and controls cannot escape into output', () => {
  const dirty = structuredClone(sample)
  dirty.sessions[0].tasks[0].title = '~~~~~~~\n<img src=x>\x1b[1m\x07'
  const md = render(dirty, { markdown: true, color: true })
  assert.match(md, /\n~~~~~~~~text\n/)
  assert.match(md, /\n~~~~~~~~$/)
  for (const text of [
    md,
    render(dirty, { command: 'tasks' }),
    JSON.parse(render(dirty, { json: true })).sessions[0].tasks[0].title,
  ]) {
    assert.doesNotMatch(text, /[\x07\x1b]/)
  }
})
