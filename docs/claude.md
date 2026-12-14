# Claude Code · private session command

## Try it

Use Node 20.11+ on PATH and Claude Code with [mods enabled](https://code.claude.com/docs/en/plugins/mods/overview#turn-mods-on-or-off). The interactive test used Linux x64 and Claude Code 2.1.346. The terminal mod API debuted in 2.1.287. Older clients may lack features this integration uses. Check `claude --version` and start in the Tokko directory.

```sh
claude plugin validate ./integrations/claude
claude --plugin-dir ./integrations/claude
```

To work elsewhere, use the absolute path to the same plugin directory in your own project. Keep it in the intact Tokko package. On Windows, quote the path. If you staged a local copy via `tokko init --apply`, use `claude --plugin-dir ./.tokko/integrations/claude` in the project. In Claude, check `/plugin` for an active Tokko mod and type `/` to confirm the command appears before entering any query. No marketplace install, auth change, status line replacement or skill is required. Existing Claude authentication applies to your coding job.

| In the prompt | Result |
| --- | --- |
| `/tokko` | Current main transcript, task progress, processed tokens and approximate context |
| `/tokko tasks`, `/tokko scope` | Task details, dependency evidence or changes |
| `/tokko context`, `/tokko tokens` | Window and usage detail |
| `/tokko history`, `/tokko agents` | Only what's recorded in this transcript |
| `/tokko budget 200k`, `/tokko budget off` | Set or clear an advisory total. Checked on queries until reload or a session change |
| `/tokko report --redact` | Detailed redacted preview. For a file use the shell export below |
| `/tokko help`, `/tokko close` | Help or dismiss immediately |

The band stays above the prompt for 45 seconds. Repeat a command to refresh it. The prompt retains focus. For long views, use Claude's **Ctrl+X then Tab** to focus the band and scroll, then return focus to the prompt. Use **Ctrl+X then Ctrl+A** to expand a collapsed band. Type `/tokko close` at the prompt to dismiss. Avoid pressing Esc at the prompt during a task, since Claude can interpret that as an interrupt. The first screen may show a waiting message or the host's last input while the log loads. A cleared, missing or unwritable transcript can leave counts unavailable.

From the Tokko package, use the exact local JSONL file for a shareable report. Review even redacted metrics before sharing.

```sh
node bin/tokko.js detail --file "session.jsonl" --redact --markdown > report.md
```

## Trust and removal

The [mod](../integrations/claude/hooks/register.js) registers [one immediate command](https://code.claude.com/docs/en/plugins/mods/api#add-a-command) and returns an empty object. Returning ordinary text can put that text into the model's context. Claude requires immediate mode off for `isTextDisplayOnly`. Tokko draws only in [AbovePrompt](https://code.claude.com/docs/en/plugins/mods/interface#pick-where-to-draw). It never requests a model response, submits a prompt, writes a status line, changes tool permissions or intercepts input. Like other mods it has the user's permissions. Review the source and trust the Node executable and plugin directory before starting.

The [session API](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) supplies the exact main transcript path and context capacity. Plain `$.session.usage()` avoids a remote token count. `$.process.run` launches Node with a fixed argument list, that transcript via `--file`, an allowlisted view and optional limit or redaction. No shell interprets the arguments. The CLI reads the log anew. A five-second process limit and 96,000-character display cap bound the operation. For larger logs, use the shell. Sidechains are outside the main view. The mod hides its band when viewing a subagent. Task titles are visible locally by default.

If a command is absent, check safe mode, `disableAllHooks`, admin policy, a conflicting command or a bad plugin path. If Node is unavailable or blocked by managed policy, use the standalone report from a permitted environment. Headless `claude -p` cannot show a band. Never assume that a text skill named `tokko` supplies this interface.

Start Claude without `--plugin-dir` to remove the integration. The mod writes no settings. Claude itself [generates TypeScript declarations](https://code.claude.com/docs/en/plugins/mods/create#get-the-types-for-your-build) in `.claude-plugin/types/` and can add `tsconfig.json` to the plugin root. The source checkout ignores them. If a staged copy now differs from the release, keep your changes. Move these generated files to a new backup folder before retrying removal when required.

```sh
mkdir tokko-types-backup &&
  mv .tokko/integrations/claude/.claude-plugin/types .tokko/integrations/claude/tsconfig.json tokko-types-backup/
node .tokko/bin/tokko.js init --remove
```

## Active-turn evidence

This test used the **real Claude CLI, interactive renderer, native tools, transcript writer and Tokko ledger**. A private loopback server supplied deterministic SSE messages under the label `claude-sonnet-4-6`. No hosted model, account or real provider token measurements were involved. Local plugin validation passed. The optional directory listing icon was absent.

The [opt-in PTY test](../test/claude-mod-live.py) launched a clean 120 × 54 terminal under a temporary home and project. Two TaskCreate calls and two TaskUpdate calls recorded a clock task and a new dependency. The fifth response began streaming and later requested a real eight-second Bash sleep. A sixth response confirmed completion. The stream was held open for the first check. The process continued during subsequent checks.

| Event | First complete result after Enter | Observed |
| --- | ---: | --- |
| Open response stream | 208 ms | 11,300 tokens from four finished requests |
| Same running sleep | 138 ms | 16,625 tokens, latest input 5,300 of 200,000 |
| Close and reopen with tasks | 122 ms | Dependency visible while the original process was still alive |
| After normal completion | 142 ms | 22,950 tokens |

Single measured run, Linux x64, Node 24.22.3, Claude Code 2.1.346. The timer used a monotonic clock and waited for matching content in the emulated terminal, excluding typing. The latest transcript usage was **331 ms old** at the running-tool inspection. Detection of the sleep through completion took 8.02 s. The host wrote separate text and tool rows sharing one assistant message ID. Both carried usage and the ledger counted it once. The first two requests contributed 3,650 unassigned tokens. The last four contributed 19,300 to the active task. A dependency alone received no invented spend.

The server observed one original prompt and six expected requests with message counts 1, 3, 5, 7, 9 and 11. It independently checked the system and message bodies for command and report markers. None matched. No query was added to the recorded conversation. The tool reported no interruption. These checks cover this host build and synthetic stream only. They do not establish behavior on a managed tenant, Windows, macOS, desktop or VS Code.

A separate paired trial queued a real user follow-up while the tool ran. The control sent no status queries. Both runs delivered the queued message in request six and made one additional tool-free title request, seven in all, with no report markers. The same sleep process finished in 8.03 s in the control and 8.04 s with Tokko. These are individual observations, insufficient to estimate a performance difference. The queued run reached the full compact snapshot in 175 ms.

A separate two-terminal trial used two copies of the harness with the same scratch project and Claude configuration directory, distinct host session IDs and separate loopback servers. The second doubled ordinary input but left cache and output fields unchanged. Both real sleeps ran concurrently. The two snapshots during execution were **16,625** and **31,625** in 161 ms and 149 ms. After completion they refreshed independently to **22,950** and **43,950**. Both runs observed exactly six requests, no report markers and 8.03 s from sleep detection to completion. The harness below reproduces single-terminal and queue checks. The shared-directory trial was a separate local experiment.

To reproduce, use a trusted Claude Code executable on Linux and Python 3.11+ with `pexpect`, `pyte` and `psutil` in a local environment. The optional test permits only its benign sleep command explicitly. It discards the temporary project, host logs and generated typings afterward. The regular Node suite uses a mock of the mod API.

```sh
node --test test/claude-mod.test.js
python3 test/claude-mod-live.py
python3 test/claude-mod-live.py --queue --control
python3 test/claude-mod-live.py --queue
```
