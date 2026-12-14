import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFile, link, mkdir, mkdtemp, rename, rm, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Sources } from '../src/files.js'

const json = (obj) => JSON.stringify(obj) + '\n'
const meta = (id, cwd, extra) => json({ type: 'session_meta', payload: { id, cwd, ...extra } })
const user = (message) => json({ type: 'event_msg', payload: { type: 'user_message', message } })
const live = { live: true }
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'tokko-files-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const codex = join(root, 'sessions', '2026', '12')
  const claude = join(root, 'projects', 'synthetic')
  await mkdir(codex, { recursive: true })
  await mkdir(claude, { recursive: true })
  const env = { CODEX_HOME: root, CLAUDE_CONFIG_DIR: root }
  return { root, codex, claude, env }
}

test('watch discovers both hosts, requires exact metadata and skips child sessions', async (t) => {
  const { codex, claude, env, root } = await setup(t)
  const source = new Sources({ env, project: root })
  assert.deepEqual((await source.poll(live)).sessions, [])
  const child = join(codex, 'child.jsonl')
  await writeFile(join(codex, 'a.jsonl'), meta('a', root) + user('quiet'))
  await writeFile(join(codex, 'b.jsonl'), meta('b', root + '-other') + user(root))
  await writeFile(join(codex, 'nested.jsonl'), meta('n', join(root, 'nested')))
  await writeFile(
    child,
    meta('child', root, { source: { subagent: { thread_spawn: { parent_thread_id: 'a' } } } }),
  )
  await writeFile(
    join(claude, 'child.jsonl'),
    json({ type: 'user', cwd: root, sessionId: 'c', isSidechain: true }),
  )
  const c = join(claude, 'main.jsonl')
  await writeFile(c, json({ type: 'user', cwd: root, sessionId: 'a', message: { content: 'hi' } }))
  await utimes(c, 1700000000, 1700000000)
  assert.deepEqual(
    (await source.poll(live)).sessions.map((s) => [s.host, s.id]),
    [
      ['codex', 'a'],
      ['claude', 'a'],
    ],
  )
  assert.deepEqual(
    (await new Sources({ env, project: root, latest: true }).poll()).sessions.map((s) => s.host),
    ['codex'],
  )
  assert.deepEqual(
    (await new Sources({ env, project: root, agent: 'claude' }).poll()).sessions.map((s) => s.host),
    ['claude'],
  )
  const explicit = await new Sources({ files: [child] }).poll()
  assert.equal(explicit.sessions[0].parentId, 'a')
  assert.match(explicit.warnings.join(' '), /overlap/i)
})

test('Windows drive, extended path and UNC matching respects directory boundaries', async (t) => {
  const { env, codex } = await setup(t)
  for (const [id, cwd] of [
    ['drive', 'C:\\DEV\\A\\'],
    ['extended', '\\\\?\\C:\\dev\\a'],
    ['unc', '\\\\BOX\\share\\a'],
    ['other', 'C:/Dev/A2'],
  ]) {
    await writeFile(join(codex, id + '.jsonl'), meta(id, cwd))
  }
  const ids = async (project) =>
    (await new Sources({ env, project }).poll()).sessions.map((s) => s.id).sort()
  assert.deepEqual(await ids('c:/dev/a'), ['drive', 'extended'])
  assert.deepEqual(await ids('\\\\box\\SHARE\\A'), ['unc'])
})

test('duplicate paths and hard links, host filter, resume and fork IDs', async (t) => {
  const { root } = await setup(t)
  const a = join(root, 'first.log'),
    b = join(root, 'link.log'),
    c = join(root, 'last.log')
  await writeFile(a, meta('a', root, { forked_from_id: 'b' }) + user('first'))
  await link(a, b)
  await utimes(a, 1700000000, 1700000000)
  const { sessions } = await new Sources({ files: [a, a, b] }).poll()
  assert.equal(sessions.length, 1)
  assert.equal(sessions[0].forkedFrom, 'b')
  assert.equal(sessions[0].events.length, 1)
  await writeFile(c, meta('a', root, { forked_from_id: 'b' }) + user('last'))
  const resumed = await new Sources({ files: [a, c], titles: true }).poll()
  assert.deepEqual(
    resumed.sessions[0].events.map((e) => e.title),
    ['first', 'last'],
  )
  assert.deepEqual((await new Sources({ files: [a], agent: 'claude' }).poll()).sessions, [])
})

test('split UTF-8, CRLF, partial records, no repeated parsing, invalid rows and final JSON', async (t) => {
  const { root } = await setup(t)
  const file = join(root, 'secret.log')
  let parsed = 0
  const normalize = (r) => {
    parsed++
    return [r.payload?.message]
  }
  const options = { files: [file], normalize }
  const source = new Sources(options)
  assert.deepEqual((await source.poll(live)).sessions, [])
  await assert.rejects(new Sources(options).poll(), (e) => !e.message.includes('secret'))
  const bytes = Buffer.from(user('café 🧭').replace('\n', '\r\n'))
  const split = bytes.indexOf('🧭') + 2
  await writeFile(file, Buffer.concat([Buffer.from('\uFEFF' + user('a')), bytes.subarray(0, split)]))
  const active = async () => (await source.poll(live)).sessions[0].events
  assert.deepEqual(await active(), ['a'])
  const before = source.revision
  assert.deepEqual(await active(), ['a'])
  assert.equal(source.revision, before)
  assert.equal(parsed, 1)
  await appendFile(file, bytes.subarray(split))
  assert.deepEqual(await active(), ['a', 'café 🧭'])
  assert.ok(source.revision > before)
  assert.equal(parsed, 2)
  await appendFile(file, 'secret\nnull\n' + user('b'))
  const result = await source.poll(live)
  assert.deepEqual(result.sessions[0].events, ['a', 'café 🧭', 'b'])
  assert.equal(result.warnings.length, 1)
  assert.ok(!JSON.stringify(result).includes('secret'))
  assert.deepEqual(result, await new Sources(options).poll())
  await appendFile(file, user('final').trim())
  assert.equal((await new Sources(options).poll()).sessions[0].events.at(-1), 'final')
})

test('rotation, same-inode rewrite past old size, truncation, disappearance and recovery', async (t) => {
  const { root } = await setup(t)
  const file = join(root, 'original.log')
  const source = new Sources({ files: [file], titles: true })
  const check = async (expected) => {
    const result = await source.poll(live)
    assert.deepEqual(
      result.sessions[0]?.events.map((e) => e.title),
      expected,
    )
    if (expected) assert.deepEqual(result, await new Sources({ files: [file], titles: true }).poll())
  }
  await writeFile(file, user('one'))
  await check(['one'])
  await writeFile(file, user('longer') + user('more'))
  await check(['longer', 'more'])
  await writeFile(file, user('x'))
  await check(['x'])
  await rename(file, file + '.old')
  await check(undefined)
  await writeFile(file, user('fresh'))
  await check(['fresh'])
  await rename(file, file + '.old2')
  await writeFile(file, user('rotated'))
  await check(['rotated'])
})

test('oversized unfinished lines are bounded and skipped through the terminator', async (t) => {
  const { root } = await setup(t)
  const file = join(root, 'large.log')
  await writeFile(file, user('first') + 'a'.repeat(16 * 1024 * 1024 + 1))
  const source = new Sources({ files: [file], titles: true })
  assert.match((await source.poll(live)).warnings.join(' '), /16 MiB/)
  await appendFile(file, user('skip') + user('last'))
  const result = await source.poll(live)
  assert.deepEqual(
    result.sessions[0].events.map((e) => e.title),
    ['first', 'last'],
  )
  assert.deepEqual(result, await new Sources({ files: [file], titles: true }).poll())
})

test('headerless Codex token_count uses a local ID and raw usage stays available', async (t) => {
  const { root } = await setup(t)
  const file = join(root, 'partial.log')
  await writeFile(
    file,
    json({ type: 'token_count', info: { last_token_usage: { input_tokens: 12, output_tokens: 3 } } }),
  )
  const {
    sessions: [s],
  } = await new Sources({ files: [file] }).poll()
  assert.equal(s.host, 'codex')
  assert.match(s.id, /^local-/)
  assert.equal(s.events[0].usage.input, 12)
})

test('mixed transcripts reject events from other sessions, even in the same directory', async (t) => {
  const { root } = await setup(t)
  const claude = (id, content) => json({ type: 'user', cwd: root, sessionId: id, message: { content } })
  for (const rows of [
    meta('a', root) + user('first') + meta('b', root) + user('other') + meta('a', root) + user('last'),
    claude('a', 'first') + claude('b', 'other') + claude('a', 'last'),
  ]) {
    const file = join(root, 'mixed.log')
    await writeFile(file, rows)
    const { sessions, warnings } = await new Sources({ files: [file], titles: true }).poll()
    assert.deepEqual(
      sessions[0].events.map((e) => e.title),
      ['first', 'last'],
    )
    assert.match(warnings.join(' '), /Multiple session IDs/)
  }
})
