import test from 'node:test'
import assert from 'node:assert/strict'
import { codexLaunch } from '../integrations/codex/client.js'

const args = ['app-server', '--listen', 'stdio://']
const prefix = 'C:\\Users\\Demo User\\AppData\\Roaming\\npm'
test('Windows prefers the native Codex binary in a trusted PATH directory', () => {
  const exe = prefix + '\\codex.exe'
  assert.deepEqual(
    codexLaunch('win32', '.;;"' + prefix + '"', (p) => p === exe),
    [exe, args],
  )
})
test('Windows resolves npm Codex without executing a batch file or shell', () => {
  for (const dir of [prefix, prefix + '\\node_modules\\.bin']) {
    const js = prefix + '\\node_modules\\@openai\\codex\\bin\\codex.js'
    const files = new Set([dir + '\\codex.cmd', js])
    assert.deepEqual(
      codexLaunch('win32', dir, (p) => files.has(p)),
      [process.execPath, [js, ...args]],
    )
  }
})
test('Windows ignores empty and relative entries and unrecognized shims', () => {
  assert.throws(() =>
    codexLaunch('win32', '.;bin;;' + prefix, (p) => !p.startsWith(prefix) || p.endsWith('.cmd')),
  )
  assert.deepEqual(codexLaunch('linux'), ['codex', args])
})
