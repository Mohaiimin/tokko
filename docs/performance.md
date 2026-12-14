# Local performance and review

Measured 14 December 2026 on shared Linux x86-64, Debian 13, kernel 6.18.64, AMD EPYC 7763, four CPU equivalents, 16 GiB cgroup memory limit, Node 24.22.3. Run `node scripts/benchmark.js` from the source checkout. The script creates and removes a synthetic log in the OS temporary directory. It uses only local files. The client experiments and active-turn response times are separate in [Codex](codex.md) and [Claude Code](claude.md).

## Two runs on the same computer

Times below are milliseconds. Each pair gives median / nearest-rank p95. With fewer than twenty samples p95 is the slowest observation. A was the initial review. B followed the ledger fixes and secondary adapter integration. System load varied during other work. Differences between runs cannot be attributed to those edits.

| Measurement | Samples per run | A | B |
| --- | ---: | ---: | ---: |
| First fresh process, demo to first output | 1 | 81.95 | 395.38 |
| Fresh processes after first invocation, demo to first output | 15 | 76.44 / 113.86 | 169.46 / 229.47 |
| Same repeated demo invocations, through process close | 15 | 80.16 / 118.24 | 179.24 / 233.15 |
| Fresh process, 10,000 records to first output | 5 | 181.13 / 217.76 | 421.26 / 670.74 |
| In-process first read and report, 10,000 records | 1 | 186.76 | 205.79 |
| Warm poll with no append, rebuild and render | 20 | 10.77 / 14.83 | 16.19 / 32.14 |
| Warm poll after each 100-record batch, rebuild and render | 60 | 12.97 / 27.55 | 14.35 / 38.57 |
| Real watch, first JSON report with 16,000 records | 1 | 280.96 | 403.05 |
| Real watch, append through next JSON report | 8 | 769.55 / 793.48 | 773.91 / 791.85 |

The cold-start proxy is elapsed time from before spawning a new Node process to its first stdout chunk. No OS caches were flushed. Timing uses the parent's monotonic clock and a pipe. Terminal painting and shell startup are excluded. The bundled demo was 3,676 bytes.

The larger file starts with 7,698,894 bytes of synthetic Claude assistant JSONL. Each unique message contains 512 text characters, 450 ordinary input tokens, 40 cache reads and 10 output tokens. A single explicit file avoids unrelated discovery costs. Every timed in-process frame runs the actual live reader, snapshot and text renderer and verifies 500 processed tokens per recorded message. The final watch experiment appends 50 records immediately after each previous snapshot and checks all eight totals before sending SIGINT. Its timing includes most of the 750 ms polling interval. An append at a different point in the interval can be seen sooner. Host logging delay is additional.

## CPU and memory

The sustained loop appends 6,000 records across 60 batches as quickly as possible. It ends at 12,324,894 bytes and 8 million tokens. Elapsed and CPU values include generating and writing the batches. Per-frame times in the table start after each write. Node's process.cpuUsage and memoryUsage measure the benchmark process, including the writer. The process.resourceUsage peak spans all preceding benchmark phases in that process and excludes child processes.

| Run | Wall ms | User CPU ms | System CPU ms | RSS before / after loop, MiB | Peak RSS, MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 974.71 | 773.38 | 237.40 | 121.19 / 163.71 | 178.59 |
| B | 1,164.15 | 893.01 | 79.98 | 135.73 / 169.52 | 182.89 |

This short stress test does not establish long-term memory stability. File reads are incremental. In-memory normalized events grow with history, and each benchmark frame replays the ledger. After these runs the CLI gained a revision cache to skip idle replay. The benchmark deliberately continues to measure a full rebuild. Updates and large histories remain the main costs. Limit selection with explicit files for large projects. Project-wide enumeration, many concurrent sessions, Windows and macOS remain outside these measurements.

## Independent checks

Replay probes caught an overcount when an amended cumulative response preceded another request and a duplicate when a named record lacked a cumulative value before its anonymous echo. The corrected cases in [ledger tests](../test/ledger.test.js) now return 40 and 10 respectively. Another probe used a synthetic private string in the project path, parent, session, prompt, model, title and dependencies. The redacted JSON, Markdown and detail views omitted it. [Renderer tests](../test/render.test.js) also exercise control characters, attempted Markdown fence closure, ASCII width and numeric consistency. These cases cannot guarantee detection of every malformed provider record.
