import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from '../integrations/claude/hooks/register.js'

async function runtime() {
  const hooks = {}
  const runs = []
  const timers = []
  let registration
  register((key, matcher, hook) => {
    if (key === 'command.run') assert.deepEqual(matcher, { command: 'tokko' })
    if (key === 'ui.render') assert.deepEqual(matcher, { component: 'AbovePrompt' })
    hooks[key] = hook || matcher
  })
  const $ = {
    plugin: { root: 'package/integrations/claude' },
    command: { register: details => { registration = details } },
    session: {
      info: () => ({ transcriptPath: '/space name/a.jsonl' }),
      usage: (...args) => {
        assert.equal(args.length, 0)
        return { context: { window: 200000, tokens: 75 } }
      }
    },
    ui: {
      invalidate: () => {},
      resolve: () => ({ Box: o => o.children.join('\n'), Text: o => o.children[0] })
    },
    clock: {
      after: (delay, callback) => {
        assert.equal(delay, 45000)
        timers.push(callback)
        return { cancel: () => {} }
      }
    },
    process: { run: argv => { runs.push(argv); return { exitCode: 0, stdout: 'Test report' } } }
  }
  await hooks['session.start']($, {}, () => {})
  assert.equal(registration.name, 'tokko')
  assert.equal(registration.immediate, true)
  const run = async args => assert.deepEqual(await hooks['command.run']($, { args }), {})
  const view = (props = {}) => hooks['ui.render']($, { props }, () => '')
  return { $, run, view, runs, timers }
}

test('Claude mod selects the exact file with argv and never replies with text', async () => {
  const { run, view, runs, timers } = await runtime()
  await run('report --redact')
  assert.deepEqual(runs[0], [
    'node', 'package/integrations/claude/../../bin/tokko.js', '--file',
    '/space name/a.jsonl', '--no-color', 'detail', '--redact', '--window', '200000'
  ])
  assert.match(view(), /Test report/)
  assert.equal(view({ view: { agentId: 'other' } }), '')
  assert.equal(view({ hasSurvey: true }), '')
  timers.at(-1)()
  assert.equal(view(), '')
})

test('Claude advisory limit is session specific and command arguments are constrained', async () => {
  const { $, run, runs, view } = await runtime()
  await run('budget 200k')
  await run('tasks')
  assert.match(view(), /Advisory session limit 200k/)
  assert.ok(runs[1].includes('--budget'))
  $.session.info = () => ({ transcriptPath: '/space name/b.jsonl' })
  await run('scope')
  assert.ok(!runs[2].includes('--budget'))
  await run('tasks --file ../other.jsonl')
  await run('budget 1;exit')
  assert.equal(runs.length, 3)
  assert.match(view(), /local view/)
  await run('close')
  assert.equal(view(), '')
})

test('Claude waits on missing transcripts and hides process failures', async () => {
  const { $, run, view, runs } = await runtime()
  $.session.info = () => ({ transcriptPath: '' })
  await run('')
  assert.equal(runs.length, 0)
  assert.match(view(), /Latest input 75/)
  $.session.info = () => ({ transcriptPath: 'secret' })
  $.process.run = () => { throw Error('private path') }
  await run('tasks')
  assert.match(view(), /unavailable/)
  assert.doesNotMatch(view(), /secret|private path/)
})

test('A slow Claude refresh cannot reopen a dismissed report', async () => {
  const { $, run, view } = await runtime()
  let resolve
  $.process.run = () => new Promise(done => { resolve = done })
  const pending = run('')
  await new Promise(done => setImmediate(done))
  await run('close')
  resolve({ exitCode: 0, stdout: 'late' })
  await pending
  assert.equal(view(), '')
})
