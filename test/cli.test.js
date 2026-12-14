import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readdirSync,
  existsSync,
  readFileSync,
  rmSync,
  unlinkSync,
} from 'node:fs'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import path from 'node:path'

const cli = fileURLToPath(new URL('../bin/tokko.js', import.meta.url))
const sample = fileURLToPath(new URL('../fixtures/settings.jsonl', import.meta.url))
const plan = fileURLToPath(new URL('../fixtures/settings.md', import.meta.url))
function sandbox(t) {
  const cwd = mkdtempSync(path.join(tmpdir(), 'tokko cli-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const env = {
    ...process.env,
    CODEX_HOME: path.join(cwd, 'codex'),
    CLAUDE_CONFIG_DIR: path.join(cwd, 'claude'),
    NO_COLOR: '1',
    TERM: 'xterm',
  }
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd, env, encoding: 'utf8' })
  return { run, cwd, env }
}

test('offline demo, safe budgets, plain output and redirected JSON', (t) => {
  const { run } = sandbox(t)
  const result = run('demo', '--json', '--budget', '60k', '--added-budget', '15K')
  assert.equal(result.status, 2)
  assert.equal(result.stderr, '')
  const report = JSON.parse(result.stdout)
  assert.equal(report.total, 60000)
  assert.equal(report.added, 15800)
  assert.equal(report.alerts.length, 1)
  const detail = run('demo', 'detail', '--ascii', '--budget', '1m')
  assert.equal(detail.status, 0)
  assert.match(detail.stdout, /Migrate legacy config/)
  assert.doesNotMatch(detail.stdout, /\x1b|[^\x00-\x7F]/)
  assert.equal(run('demo', '--added-budget', '15800').status, 0)
  assert.match(run('--help').stdout, /--redact/)
  assert.match(run('--version').stdout, /^\d+\.\d+\.\d+/)
})

test('explicit logs, plan, multiple files and redacted sharing', (t) => {
  const { run } = sandbox(t)
  const result = run(
    '--file',
    sample,
    '--file',
    sample,
    'tasks',
    '--plan',
    plan,
    '--redact',
    '--markdown',
  )
  assert.equal(result.status, 0)
  assert.match(result.stdout, /60,000/)
  assert.doesNotMatch(result.stdout, /Migrate legacy config|settings-example|settings-app|\x1b/)
  assert.equal(run('--agent', 'codex', '--file', sample).status, 1)
})

test('invalid flags and failed reads never echo sensitive argument values', (t) => {
  const { run } = sandbox(t)
  for (const args of [
    ['--budget', '3.2m'],
    ['--window', '0'],
    ['--file', 'PRIVATE'],
    ['--plan', 'PRIVATE'],
    ['--json', '--markdown'],
    ['--PRIVATE'],
    ['--agent', 'PRIVATE'],
    ['PRIVATE'],
    ['demo', '--file', 'PRIVATE'],
    [],
  ]) {
    const result = run(...args, '--redact')
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.ok(result.stderr)
    assert.doesNotMatch(result.stderr, /PRIVATE|\.js:\d+/)
  }
})

test('setup preview and doctor are read-only, install repeats safely, edits prevent removal', (t) => {
  const { cwd, run } = sandbox(t)
  const target = path.join(cwd, '.tokko')
  const settings = path.join(cwd, '.claude', 'settings.json')
  mkdirSync(path.dirname(settings))
  writeFileSync(settings, '{"unchanged":true}')
  assert.equal(run('init', '--agent', 'claude').status, 0)
  const diagnosis = run('doctor', '--agent', 'claude', '--json')
  assert.equal(JSON.parse(diagnosis.stdout).clients[0].logs, 'missing')
  assert.deepEqual(readdirSync(cwd), ['.claude'])
  assert.equal(run('init', '--apply').status, 0)
  assert.match(run('init', '--apply').stdout, /Already staged/)
  const staged = path.join(target, 'bin', 'tokko.js')
  const local = (...args) => spawnSync(process.execPath, [staged, ...args], { cwd, encoding: 'utf8' })
  assert.equal(JSON.parse(local('demo', '--json').stdout).total, 60000)
  const extra = path.join(target, 'notes.txt')
  writeFileSync(extra, 'unrelated')
  assert.equal(run('init', '--remove').status, 1)
  assert.equal(readFileSync(extra, 'utf8'), 'unrelated')
  unlinkSync(extra)
  const file = path.join(target, 'skills', 'tokko', 'SKILL.md')
  const before = readFileSync(file)
  writeFileSync(file, 'edited')
  assert.equal(local('init', '--remove').status, 1)
  assert.equal(readFileSync(file, 'utf8'), 'edited')
  writeFileSync(file, before)
  assert.equal(local('init', '--remove').status, 0)
  assert.equal(existsSync(target), false)
  assert.equal(run('init', '--remove').status, 0)
  assert.equal(readFileSync(settings, 'utf8'), '{"unchanged":true}')
})

test(
  'empty watch discovers a new file, waits for full UTF-8, matches snapshot and exits',
  {
    timeout: 15000,
  },
  async (t) => {
    const { cwd, env, run } = sandbox(t)
    const child = spawn(process.execPath, [cli, 'watch', '--json'], { cwd, env })
    const exit = once(child, 'exit')
    t.after(() => {
      if (child.exitCode === null) child.kill()
    })
    const frames = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
    const [waiting] = await once(child.stderr, 'data')
    assert.match(waiting.toString(), /Waiting/)
    const dir = path.join(env.CLAUDE_CONFIG_DIR, 'projects', 'synthetic')
    mkdirSync(dir, { recursive: true })
    const log = path.join(dir, 'sample.jsonl')
    const entry = (id, n) =>
      JSON.stringify({
        cwd,
        sessionId: 'demo',
        type: 'assistant',
        message: { id, content: 'café', usage: { input_tokens: n, output_tokens: 2 } },
      }) + '\n'
    const next = Buffer.from(entry('two', 12))
    const cut = next.indexOf('é') + 1
    writeFileSync(log, Buffer.concat([Buffer.from(entry('one', 10)), next.subarray(0, cut)]))
    assert.equal(JSON.parse((await frames.next()).value).total, 12)
    writeFileSync(log, next.subarray(cut), { flag: 'a' })
    const observed = JSON.parse((await frames.next()).value)
    assert.equal(observed.total, 26)
    assert.deepEqual(observed, JSON.parse(run('--json').stdout))
    child.kill('SIGINT')
    const [code] = await exit
    // Windows simulates SIGINT with TerminateProcess for child.kill().
    if (process.platform !== 'win32') assert.equal(code, 0)
  },
)
