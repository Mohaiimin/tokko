# Terminal guide

Use Node.js 20.11 or later. Run these commands from the extracted source directory. They require no package install, account or agent. A local launcher can replace `node bin/tokko.js` throughout.

```sh
node bin/tokko.js demo
node bin/tokko.js demo scope
node bin/tokko.js demo --json --added-budget 15k
node bin/tokko.js --file fixtures/settings.jsonl --plan fixtures/settings.md --redact --markdown
```

The third command deliberately exits 2. It still prints valid JSON because the example contains 15,800 tokens of added work.

## Select a project

```sh
node bin/tokko.js --project ../my-app
node bin/tokko.js tasks --project ../my-app --agent codex --latest
node bin/tokko.js detail --project ../my-app --plan ../my-app/release.md
node bin/tokko.js history --file first.jsonl --file second.jsonl
node bin/tokko.js --project ../my-app --budget 150k --added-budget 20k
node bin/tokko.js --project ../my-app --redact --markdown > report.md
```

Default discovery matches the recorded starting directory exactly. `--file` bypasses home discovery. `--latest` means most recently modified within the selection. It cannot identify the invoking session. See [file selection and recovery](files.md) for platform-specific rules and limits.

| View | How to read it |
| --- | --- |
| `report` or no command | Current task if one is active, planned and added totals, request-only and unassigned usage, latest input. |
| `tasks` and `scope` | Per-task usage and changes since the observed or supplied baseline. Removed tasks retain their usage. |
| `tokens` and `context` | Component counts, model totals or window estimates. Use `--window 128k` as a fallback capacity. |
| `agents` and `history` | Observed agent relationships or sessions. Auto-discovery excludes child logs. |
| `detail` | All sections. JSON and Markdown always contain the full report. |

`--plan` accepts Markdown checklist items such as `- [ ] Build settings` in UTF-8. Indent subtasks below a parent. Watch reads the checklist once at startup. With multiple sessions each gets its own copy of the baseline. Task names can contain sensitive information. `--titles` opts in to short request excerpts. `--redact` takes priority and removes names, excerpts, identifiers and project paths. Review exports for sensitive dates or patterns before sharing.

Choose `--json` or `--markdown`. Terminal output respects `NO_COLOR`, `--no-color` and pipes. `--ascii` uses plain symbols. User text can still contain Unicode. Amounts are whole tokens with optional case-insensitive decimal suffixes `k` and `m`, so `1m` means 1,000,000. A snapshot exits 0 within limits, 1 on invalid input or no matches, and 2 for **strictly more** than either limit. Budgets apply to the selected sessions for the current invocation and have no authority over the agent.

## Follow a task

```sh
node bin/tokko.js watch tasks --project ../my-app
node bin/tokko.js watch --file fixtures/settings.jsonl --json
```

The first poll starts immediately. Subsequent polls wait 750 ms after the preceding poll. A watch can start before the first session appears. Interactive output uses a temporary terminal screen. Press `q` or Ctrl+C to exit. Use `j` and `k` or the arrow keys to scroll. Switch views with `r` summary, `t` tasks, `s` scope, `c` context, `u` tokens, `a` agents, `h` history or `d` detail. Piped JSON emits one line per changed snapshot. An empty selection prints a waiting hint to stderr. Watch continues when a budget is exceeded.

## Preview and remove project setup

```sh
node bin/tokko.js doctor
node bin/tokko.js init --project ../my-app
node bin/tokko.js init --project ../my-app --apply
```

Diagnostics and the preview check log-directory accessibility and known client names on PATH. They can invoke a detected executable with `--version`. Use a trusted PATH. No shell is used. Windows batch shims are detected without executing them. Unknown versions, missing clients and unreadable directories are reported. Finding a binary cannot establish that a host allows mods. If discovery fails, confirm the configured log root, use an explicit readable JSONL file, or try the demo.

The apply command creates a self-contained `.tokko` directory in the existing project, including the runtime, host integrations, example and optional skill. The directory may appear as untracked in that project's Git status. Tokko leaves host settings, Git configuration and ignore rules unchanged. No hooks or skills are enabled automatically. From the selected project, choose a command.

```sh
node .tokko/bin/tokko.js demo
node .tokko/bin/tokko.js codex
claude --plugin-dir ./.tokko/integrations/claude
```

The Codex command starts a separate client. Claude loads the mod for one session. Closing these clients ends the integrations. To remove the staged files, run this from the same project.

```sh
node .tokko/bin/tokko.js init --remove
```

Repeat setup with the same release to check the copy. Existing changes, extra files and symlinks cause a refusal before removal. Inspect the directory and save any edits separately before restoring an exact copy. Remove the current release before staging a different one. A checksum protects against accidental edits. Treat the local package as trusted code, since changing the executable itself can change removal behavior.

Run `node --test test/cli.test.js` from source for offline CLI checks. On POSIX systems, `python3 test/watch-pty.py` exercises task navigation, resize and Ctrl+C in an isolated terminal and verifies that terminal settings are restored.
