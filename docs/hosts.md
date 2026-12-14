# More hosts

These are optional local integrations. Codex and Claude Code have separate [Codex](codex.md) and [Claude](claude.md) reports. Checks below used Linux x86-64, Node 24.22.3 and Bun 1.4.5 for OMP. The only model used was a scripted local chat-completions endpoint named `fixture`. No billable inference or private logs were used.

## Compatibility · 14 December 2026

**V** verified on the version and path shown. **P** partial, including parser-only tests. **–** unsupported by this Tokko build. **?** untested. Detection refers to recognizing the active session or explicitly supplied file. There is no automatic project-wide search for these hosts. Slash support means a local extension command, never a stock built-in.

| Host and version run | Detect | Tokens | Context | Task updates | Slash | Busy tool | Subagents | History | Evidence and limits |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Pi 1.10.0 | V | V | V | P | V | V | – | P | Active branch. Assistant markers tested synthetically. JSONL can include other branches. |
| Oh My Pi 19.6.0 | V | V | V | P | V | V | – | P | Native todo snapshots tested synthetically. Explicit auxiliary usage stays unassigned. |
| OpenCode 1.19.6 | V | P | P | P | V | V | – | P | Only loaded messages. Final counts verified. Pending usage while tool ran. Native todo replay tested synthetically. |
| Gemini CLI, source review | P | P | P | P | – | – | – | P | Synthetic JSONL, capacity via `--window`. No live CLI test. |
| GitHub Copilot CLI, SDK review | ? | – | – | – | – | – | – | – | Requires live SDK event validation. |
| Cursor CLI, docs | ? | – | – | – | – | – | – | – | No stable token source verified. |
| Warp Agent CLI, docs | ? | – | – | – | – | – | – | – | Native task display and account history. |
| T3 Code, source review | ? | – | – | – | – | – | – | – | Host integrations underneath may write supported logs. |

## Run and remove

From the source root, launch one client with the indicated extension. From a project where you ran `tokko init --apply`, prepend `.tokko/` to the integration paths. Keep the rest of the package beside the extension. Check that the command appears in the host's completion menu before invoking it. Without the extension, raw input may be sent as a prompt.

```sh
pi -e ./integrations/secondary/pi.js
omp -e ./integrations/secondary/omp.js
```

Use `/tokko` to refresh the current branch, `/tokko tasks` to expand, `/tokko next` and `/tokko prev` to page, and `/tokko close` to dismiss. The widget auto-hides after 30 seconds. Try `/tokko scope`, `/tokko tokens`, `/tokko context` or `/tokko help`. History and agents here cover only the current branch. `/tokko budget 200k` sets a warning for snapshots of this session in this extension instance. Use `/tokko budget off` to clear it. Relaunch without `-e` to remove.

For OpenCode, create a new temporary TUI configuration file outside the integration directory. For example, save the following as `tokko-tui.json` in the source root. Keep existing user configuration intact. The file path in the array is relative to this JSON file.

```json
{"plugin":["./integrations/secondary/opencode.js"]}
```

```sh
OPENCODE_TUI_CONFIG="$PWD/tokko-tui.json" opencode
```

Open a session. Select **Tokko** from the palette or select `/tokko` in slash completion. Use Enter to dismiss the dialog. OpenCode dispatches palette names, so choose **`/tokko-tasks`**, `/tokko-context`, `/tokko-tokens` or `/tokko-scope`. **Avoid space-separated arguments in OpenCode.** Free text can enter the prompt. The host's alert may clip long lists. Relaunch without the one-command environment override and remove only the temporary JSON file. No plugin registration file is edited by Tokko.

For offline reports select a single JSONL file. Review titles locally or add `--redact` before sharing.

```sh
tokko tasks --agent pi --file ./session.jsonl
tokko tasks --agent omp --file ./session.jsonl
tokko tokens --agent gemini --file ./session.jsonl --window 128000
```

Use a window size appropriate for the recorded model. Pi-family files replay **all** recorded branches in file order. Prefer the active extension for a current task view after branching. A normal Pi v3 header and an OMP header can look identical. Specify the host when needed. Gemini's project hash cannot establish the working directory. The adapter handles full JSONL messages, with warnings on patches and rewinds. It skips legacy single-object exports. Keep forks and child sessions separate to avoid overlapping history.

## Controlled terminal results

One repeat per client after integration, using [the optional Linux test](../test/secondary-live.py). The test starts a new client in its own temporary home and project. Its synthetic first response starts a five-second shell timer with observable start and finish files. During that command the harness enters the registered command in the client's own prompt, closes it, expands it and closes it again. With normal work complete, it reopens the result. The measurements start immediately after sending Enter and end when a Python terminal emulator sees the expected text. User typing, cold start and model delay are excluded.

| Client | First visible | Close | Expand | Reopen | Usage while busy → after completion | HTTP requests before check → final |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| Pi | 36 ms | 10 ms | 18 ms | 34 ms | 125 → 250 | 1 → 2 |
| OMP | 83 ms | 33 ms | 65 ms | 30 ms | 125 → 250 | 8 → 9 |
| OpenCode | 48 ms | 21 ms | 29 ms | 34 ms | waiting → 250 | 1 → 2 |

Each client completed the shell command. The request count stayed unchanged through the active checks. Two calls advertised the shell tool per client. OMP additionally made seven startup requests without it before the check. Neither command strings nor distinctive report fragments appeared in the inspected request bodies. Pi and OMP had recorded the first 100 input and 25 output tokens by the busy snapshot. OpenCode had no usable message count until later. Timestamps in the readout describe recorded data, which can trail the running turn.

The OMP fixture disables post-turn composer predictions. A separate run with predictions on produced one additional 125-token `model_usage` record. Offline replay returned 375 total with 125 unassigned. The Pi session file returned 250. These runs exercised the actual clients and local synthetic streams. They did not test real providers, input during streaming generation, pre-existing queued prompts, live parallel same-directory sessions, native Windows or macOS. A command that was already queued or streamed by another mechanism cannot be recalled by these extensions.

Run `node --test test/secondary.test.js` offline. To repeat the PTY tests, make the listed clients available on PATH, use a private Python environment with `pexpect` and `pyte`, then run `python3 test/secondary-live.py pi`, replacing `pi` with `omp` or `opencode` as appropriate. They exercise new processes only. Client startup behavior and connectivity remain under host control.

## Evidence and expansion paths

- **Pi and OMP.** Pi [extensions](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md), [session format](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/session-format.md) and [message fields](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/message-types.md) describe widgets, branches and cache dimensions. Both [Pi](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/agent-session.ts) and [OMP](https://github.com/can1357/oh-my-pi/blob/main/packages/coding-agent/src/session/agent-session.ts) dispatch extension commands before the streaming queue. OMP [todo](https://github.com/can1357/oh-my-pi/blob/main/packages/coding-agent/src/tools/todo.ts) records committed phases in structured metadata. Tokko flattens phases. Input adds cache reads and writes, output includes reasoning. Nested model usage on arbitrary tool results is excluded to avoid counting children twice.
- **OpenCode.** [TUI plugin contract](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/opencode/specs/tui-plugins.md), [autocomplete](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/tui/src/component/prompt/autocomplete.tsx) and [usage normalization](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/opencode/src/session/session.ts) support a private dialog over the routed session. Tokko adds cache reads and writes to normal input and reasoning to ordinary output. It uses message totals once, ignoring mirrored step totals. Earlier unloaded messages, child sessions and unseen todos may be missing. Compare with a full export before relying on long histories.
- **Gemini.** [Custom commands](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/custom-commands.md) expand prompts. [Hooks](https://github.com/google-gemini/gemini-cli/blob/main/docs/hooks/reference.md) operate on lifecycle events. Neither establishes a private busy command. The [recorder](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/services/chatRecordingService.ts) stores conversation records under the project temp directory in `chats`. [Usage metadata](https://ai.google.dev/api/generate-content) counts cache inside prompts, tool prompts separately and thoughts in addition to candidate output. Next validate patch replay against client recordings.
- **GitHub Copilot CLI.** [SDK commands](https://github.com/github/copilot-sdk/blob/main/nodejs/README.md#commands) allow a session owner to register handlers. The [event schema](https://github.com/github/copilot-sdk/blob/main/nodejs/src/generated/session-events.ts) marks `assistant.usage` ephemeral, includes cache reads and writes within input, and exposes `session.usage_info`. A journal reader alone can miss calls. Test a live client-owned session and private display before supporting it.
- **Cursor CLI.** [CLI flags](https://cursor.com/docs/cli/reference/parameters) expose stream JSON. [Hooks](https://cursor.com/docs/hooks) carry session IDs and nullable transcript paths. Check which CLI builds expose request counts and tool metadata. A blocking prompt hook risks interfering with work.
- **Warp.** [Conversations](https://docs.warp.dev/agents/cli/agent-conversations/) include task lists and Markdown export. [Reference](https://docs.warp.dev/agents/cli/reference/) documents skills, `/usage` and `/cost`. Account credits and exported prose cannot reconstruct request tokens. Wait for a structured local interface.
- **T3 Code.** [Architecture](https://github.com/pingdotgg/t3code/blob/main/docs/internals/01_architecture.md) describes persisted event projections. [Usage](https://github.com/pingdotgg/t3code/blob/main/docs/user/usage.md) reads consented provider histories. [Thread commands](https://github.com/pingdotgg/t3code/blob/main/docs/user/cli.md) offer a path to validate thread identity. Prefer provider histories once, with consent.
- **Other clients.** [ACP](https://agentclientprotocol.com/protocol/prompt-turn) offers session updates including plans and context usage. Check support per implementation. Occupancy alone says little about cumulative token processing.
