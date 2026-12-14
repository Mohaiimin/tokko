# Finding and following sessions

Run `tokko` in the directory where the agent started. Supply `--project DIR` to select another directory. Tokko compares normalized absolute paths exactly, with case folding for Windows drive and UNC paths. A child directory, a similar folder name or a path in a prompt does not qualify. Use the spelling recorded by the host for symlinked projects. Tokko never resolves a path from a transcript against the filesystem.

| Host | Automatic JSONL search | Project and identity |
| --- | --- | --- |
| Codex | `$CODEX_HOME/sessions` or `~/.codex/sessions` | The first recorded `session_meta.payload.cwd` or `turn_context.payload.cwd` and the thread ID in `session_meta.payload.id` |
| Claude Code | `$CLAUDE_CONFIG_DIR/projects` or `~/.claude/projects` | First top-level `cwd` on a user, assistant, system or progress record and `sessionId` |
| Pi, Oh My Pi, Gemini | Explicit `--file` only | Session header. Use `--agent omp` when a Pi-compatible header is ambiguous. Gemini project hashes cannot establish a directory match. |

Automatic searches skip symlink entries inside the stores, Claude subagent directories and agent files, and identified sidechain or Codex subagent logs. Pass an explicit child log to inspect it. Without shared request IDs, a child may overlap its parent. Check warnings before combining them.

## Selection and recovery

- Repeat `--file PATH` for specific UTF-8 JSONL files. This bypasses both home stores and skips directory filtering unless you also pass `--project`. Files need no particular suffix. Use `--agent` for partial logs without recognizable headers. A missing or unreadable explicit file fails a snapshot. Watch retries it.
- `--latest` selects the most recently modified matching session. For a specific invocation, select its transcript directly. A file's modification time can differ from its last usage time.
- Paths to the same physical file are read once. Fragments with the same host and stable session ID are joined in file modification order. Session files with no stable ID use a local path hash. Forks retain their separate thread IDs. One file should represent one logical session. Codex thread headers and Claude message IDs indicating a different session trigger a warning. Tokko skips the conflicting records. Copied histories, forks and out-of-order fragments with missing request IDs can give ambiguous totals. Prefer the original files.
- Watch polls the current files and rescans the stores for new ones. It processes complete newline-terminated records. An unfinished line is reread on growth, preserving split UTF-8. A one-shot snapshot also accepts valid final JSON without a trailing newline.
- A rotation, shrink or observed rewrite rebuilds the affected file. The display reflects the files currently selected. To include a rotated archive outside the store, pass it explicitly. Appends check fingerprints of the first and last 1 KiB of the previous bytes. A rewrite confined to the middle followed by growth can evade that check. Restart watch or run a fresh snapshot after editing logs manually.
- Records over 16 MiB, malformed JSON and invalid UTF-8 are skipped with generic warnings. Read buffers are 64 KiB. Watch keeps normalized events and file metadata in memory, so memory and replay cost grow with selected history. No index or transcript copy is written. Narrow the selection with `--file` for very large stores.

Run `node --test test/files.test.js` for synthetic recovery, identity, Windows path matching and discovery checks. Path tests on Linux do not establish native Windows execution.
