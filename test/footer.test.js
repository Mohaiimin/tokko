import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

test('footer uses the displayed thread, keeps names private and declines mismatched metadata', (t) => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const home = mkdtempSync(join(tmpdir(), 'tokko test '))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const dir = join(home, 'sessions', '2026', '12', '14')
  mkdirSync(dir, { recursive: true })
  for (const [id, input] of [
    ['first', 10],
    ['second', 50],
    ['wrong', 90],
  ]) {
    const rows = [
      { type: 'session_meta', payload: { id: id === 'wrong' ? 'unrelated' : id, cwd: home } },
      {
        type: 'response_item',
        payload: {
          type: 'function_call',
          name: 'update_plan',
          arguments: JSON.stringify({ plan: [{ step: 'PRIVATE TASK', status: 'completed' }] }),
        },
      },
      {
        type: 'token_usage_record',
        payload: { response_id: 'r', usage: { input_tokens: input, output_tokens: 1 } },
      },
    ]
    writeFileSync(
      join(dir, 'rollout-test-' + id + '.jsonl'),
      rows.map((x) => JSON.stringify(x)).join('\n') + '\n',
    )
  }
  const uri = 'ui://tokko/statusline'
  const read = (id) => ({
    method: 'resources/read',
    params: { uri, _meta: { 'com.openai/codex-statusline-state': { thread: { id } } } },
  })
  const input =
    [
      { method: 'tools/list' },
      read('first'),
      read('second'),
      read('wrong'),
      { method: 'tools/call', params: { name: 'statusline' } },
      read('first'),
    ]
      .map((q, id) => JSON.stringify({ jsonrpc: '2.0', id, ...q }))
      .join('\n') + '\n'
  const r = spawnSync(
    process.execPath,
    [join(root, 'integrations', 'codex', 'tokko-footer.mjs'), root, home],
    { input, encoding: 'utf8', timeout: 10000 },
  )
  assert.equal(r.status, 0, r.stderr)
  const results = r.stdout
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x).result)
  assert.equal(results[0].tools[0]._meta['openai/ui'].entrypoints[0].resourceUri, uri)
  assert.match(results[1].contents[0].text, /11 tokens.*1\/1 done/)
  assert.match(results[2].contents[0].text, /51 tokens/)
  assert.match(results[3].contents[0].text, /waiting for log/)
  assert.doesNotMatch(results[4].content[0].text, /tokens|done/)
  assert.match(results[5].contents[0].text, /11 tokens/)
  assert.doesNotMatch(r.stdout, /PRIVATE TASK|91 tokens/)
})
