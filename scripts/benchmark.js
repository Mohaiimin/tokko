// Local synthetic traffic only. No agent processes, model calls or home discovery.
import { appendFile, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir, cpus, availableParallelism } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'

const cli = fileURLToPath(new URL('../bin/tokko.js', import.meta.url))
const dir = await mkdtemp(join(tmpdir(), 'tokko-bench-'))
const file = join(dir, 'sample.jsonl')
const now = () => performance.now()
const round = (n) => +n.toFixed(2)
function distribution(samples) {
  const sorted = [...samples].sort((a, b) => a - b)
  const pct = (p) => round(sorted[Math.ceil(sorted.length * p) - 1])
  return { n: samples.length, medianMs: pct(0.5), p95Ms: pct(0.95) }
}

async function startup(args) {
  const start = now()
  const proc = spawn(process.execPath, [cli, ...args], { stdio: ['ignore', 'pipe', 'inherit'] })
  let first,
    output = ''
  proc.stdout.on('data', (b) => {
    first ??= now()
    output += b
  })
  const [status] = await once(proc, 'close')
  assert.equal(status, 0)
  assert.match(output, /TOKKO/)
  return { first: round(first - start), exit: round(now() - start) }
}

let sent = 0
async function append(n) {
  const lines = []
  for (let i = 0; i < n; i++) {
    lines.push(
      JSON.stringify({
        type: 'assistant',
        timestamp: '2026-01-01T00:00:00Z',
        sessionId: 'synthetic',
        cwd: '/example',
        message: {
          model: 'synthetic',
          id: 'id' + ++sent,
          usage: { input_tokens: 450, cache_read_input_tokens: 40, output_tokens: 10 },
          content: [{ type: 'text', text: 'a'.repeat(512) }],
        },
      }),
    )
  }
  await appendFile(file, lines.join('\n') + '\n')
}
async function realWatch() {
  const start = now()
  const child = spawn(process.execPath, [cli, 'watch', '--file', file, '--json'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const close = once(child, 'close')
  const guard = setTimeout(() => child.kill('SIGKILL'), 20000)
  const times = []
  let first, tick
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      const seen = now()
      assert.equal(JSON.parse(line).total, 500 * sent)
      if (tick) times.push(seen - tick)
      else first = seen - start
      if (times.length === 8) break
      tick = now()
      await append(50)
    }
    assert.equal(times.length, 8)
    return { firstMs: round(first), appendToReport: distribution(times) }
  } finally {
    child.kill('SIGINT')
    await close
    clearTimeout(guard)
  }
}

try {
  const cold = await startup(['demo'])
  const repeated = []
  for (let i = 0; i < 15; i++) repeated.push(await startup(['demo']))
  await writeFile(file, '')
  await append(10000)
  const bytes = (await stat(file)).size
  const large = []
  for (let i = 0; i < 5; i++) large.push((await startup(['--file', file])).first)
  const { Sources } = await import('../src/files.js')
  const { snapshot } = await import('../src/ledger.js')
  const { render } = await import('../src/render.js')
  const src = new Sources({ files: [file] })
  async function frame() {
    const t = now()
    const { sessions, warnings } = await src.poll({ live: true })
    const result = snapshot(sessions, { warnings })
    assert.equal(result.total, sent * 500)
    assert.match(render(result), /TOKKO/)
    return now() - t
  }
  const initial = await frame(),
    idle = [],
    active = []
  for (let i = 0; i < 20; i++) idle.push(await frame())
  const base = process.memoryUsage().rss
  const cpu = process.cpuUsage(),
    start = now()
  for (let i = 0; i < 60; i++) {
    await append(100)
    active.push(await frame())
  }
  const elapsed = now() - start
  const used = process.cpuUsage(cpu)
  const sustained = {
    ...distribution(active),
    records: sent,
    bytes: (await stat(file)).size,
    elapsedMs: round(elapsed),
    userMs: round(used.user / 1000),
    sysMs: round(used.system / 1000),
    startRssMiB: round(base / 2 ** 20),
    endRssMiB: round(process.memoryUsage().rss / 2 ** 20),
    processPeakMiB: round(process.resourceUsage().maxRSS / 1024),
  }
  const watch = await realWatch()
  console.log(
    JSON.stringify(
      {
        cpu: cpus()[0].model,
        parallelism: availableParallelism(),
        node: process.version,
        os: process.platform,
        cold,
        repeatFirst: distribution(repeated.map((x) => x.first)),
        repeatExit: distribution(repeated.map((x) => x.exit)),
        large: { bytes, ...distribution(large) },
        initialMs: round(initial),
        idle: distribution(idle),
        sustained,
        watch,
      },
      null,
      2,
    ),
  )
} finally {
  await rm(dir, { recursive: true, force: true })
}
