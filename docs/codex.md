# Codex • choose where to run Tokko

**Stock Codex CLI 0.172.0-alpha.2 rejects `/tokko`.** Its own `/status` still works mid-turn. For an immediate, dismissible report, start a **separate terminal client** backed by the real Codex App Server. It starts a new thread. It cannot attach to an existing stock prompt.

## Try the client

Use a trusted project, Node 20.11 or newer and an installed, configured `codex` executable on PATH. Use your existing Codex provider and sign-in. From the project directory, point Node at your extracted Tokko source, for example when Tokko is a sibling directory.

```sh
codex --version
node ../tokko/bin/tokko.js codex
```

If locally installed, the equivalent command is `./node_modules/.bin/tokko codex`. An optional `--plan ./release.md` fixes the baseline to your checklist. No registration, config edit, skill or background service is required.

1. Wait for `ready ›`. Enter a normal request you want Codex to carry out. This starts ordinary provider work under your existing host permissions and may incur usage.
2. At `working ›`, enter `/tokko`. Check the update time, current work and added share. Repeat for a new reading. During a long command you may see the previous reading or **Waiting for usage**.
3. Try `/tokko tasks`, `/tokko scope`, `/tokko context` or `/tokko tokens`. Use `/next` and `/prev` on long panels. `/close` or Ctrl+C dismisses a panel. While it's open, the job continues. The prompt shows how many ordinary follow-ups remain queued.
4. `/tokko report --redact` hides names in that panel. `/tokko budget 200k` sets a warning for this client session. `/tokko budget off` clears it. No command can stop work for exceeding a budget.
5. Use `/exit` when idle. No changes to undo. If installed through a local package, remove it with `npm uninstall tokko` from that installation directory. Codex retains its own session history as usual.

**Limits.** The client supports one thread and single-line input. Plain lines sent during work queue subsequent turns. Unknown slash commands stay local. Built-in Codex commands, interactive approvals, steering, resume, rich tool output and the full stock UI are unavailable here. Approval requests are declined and unsupported server requests fail closed. Use stock Codex for work requiring those interactions. `/quit!` deliberately disconnects and can interrupt work. It is unnecessary for dismissing a report. The client previews the tail of streamed assistant text at the prompt, then prints each completed message. While a panel is open, completed output is buffered until dismissal. Long display messages are clipped at 100,000 characters with a notice and deferred output is bounded at 1 million characters. Redaction applies to reports only. The conversation, including assistant-written markers, remains visible outside the report.

For ordinary **offline shell reports** on existing stock sessions, use the following from your project.

```sh
node ../tokko/bin/tokko.js tasks --agent codex
node ../tokko/bin/tokko.js history --agent codex
node ../tokko/bin/tokko.js --file ./sample.jsonl --redact --markdown
```

The shell reader checks `$CODEX_HOME/sessions` or `~/.codex/sessions` and matches the recorded project directory. Shell history can include multiple threads. The client's history and agents views cover only the thread it owns. It never guesses from a filename or timestamp. If discovery fails, check `doctor`, read permissions and the recorded working directory. A host version that stores only paginated history may lack readable JSONL.

## What happens when you press Enter

The [client](../integrations/codex/client.js) starts `codex app-server --listen stdio://`, initializes, starts a thread, and filters notifications by the exact returned thread ID. Only queued regular input can call `turn/start`. Slash input dispatches locally to a snapshot of recorded events. No status query is sent over the protocol. A TTY uses its own alternate screen. Reopening a panel rebuilds the snapshot from accumulated session events.

[App Server](https://learn.chatgpt.com/docs/app-server) reports `turn/plan/updated`, `thread/tokenUsage/updated`, item and turn events. The first complete observed plan or assistant marker set becomes a baseline if no checklist was supplied. A second marker set may appear before the request's usage reaches the client. The app timestamps notifications on receipt. The latest sample may lag provider work substantially. Peaks and task assignment remain estimates. The live test used assistant markers because the fixture's tool list lacked `update_plan`. Native plan notification handling is separate from this proof. Mid-thread model changes and independent child threads were outside this test.

Rollouts are a different interface. In our test they contained [per-response records](https://github.com/openai/codex/blob/rust-v0.172.0-alpha.2/codex-rs/protocol/src/protocol.rs#L2597-L2645) and cumulative `event_msg.token_count` for the same work. The per-response record could precede a tool result and the corresponding counter could follow it. Match the two before summing. The recorded user text came from `response_item.message`. Authenticated production formats, pricing and provider limits were not validated.

## Reproduce the controlled trial

From the source tree on Linux with Python 3.10+, `pexpect` (tested 4.9.0), Node and the tested Codex version available, run the following.

```sh
python3 test/live-codex.py
```

The [opt-in harness](../test/live-codex.py) creates temporary homes and projects, starts a loopback Responses provider, and drives only its own child terminals with ordinary text. A real shell writes start and finish sentinels around a four-second sleep inside the fixture. The provider supplies scripted function calls, streamed text and synthetic token counts. **No hosted inference, paid account, or live model was used.** The model label was `gpt-5.4`. The test disables host analytics and startup updates. It checks request bodies in memory and emits only aggregate measurements. Cleanup discards generated rollouts and configuration.

### Observed 14 December 2026

Debian 13 x86-64, AMD EPYC 7763, Node 24.22.3, Codex CLI 0.172.0-alpha.2. A pseudo-terminal measured time from Enter to the first matching report text and to the final panel footer. These figures exclude keystroke entry, startup and physical screen paint. Sample age uses the loopback server's completion timestamp for the displayed request.

| Client and moment | Observed result | Age of displayed usage |
| --- | --- | --- |
| Stock CLI during the timer | Native `/status` rendered after 7.7 ms. `/tokko` rejected after 3.5 ms. | Native card only |
| Tokko during streamed text, one query | Stream preview visible. First report text in 8.8 ms, full panel in 9.0 ms. | 139 ms |
| Tokko during two simultaneous timers, six queries | Compact, expanded and reopened for each thread. First text in 1.0–5.0 ms. Full panel in 1.0–5.0 ms. | 1.19–1.21 s |
| Tokko after completion, two queries | Refreshed totals of 12,300 and 12,780 in 1.4 and 1.5 ms. | 28 and 174 ms |

Two clients shared the same directory and Codex home. The compact panel showed **1,230** in A and **2,130** in B during work. The first assistant marker named *Prepare timer*. The second completed that item and introduced *Check timer*. Both expanded panels showed the added task. `/close` restored input focus. A held one intentionally queued prompt throughout the shell test and B held zero.

- Both timers were between the start and finish sentinels during every shell query. The tool round trips were 4.076 and 4.095 seconds. The stock comparison took 4.114 seconds. All returned the expected result.
- Each original turn made three scripted requests. The first three response records belonged to the same turn in each rollout. Start and completion IDs matched with no abort. Only the deliberate follow-up in A started a fourth request. Stock also issued one auxiliary title request.
- A separate check inspected **every provider payload**, including requests after dismissal, for command names and distinctive report strings. None appeared. Assistant-authored task markers are ordinary conversation and intentionally visible to the model.
- Replaying each generated rollout through the shell JSON reader produced the same totals as summing its per-response records. All three runs retained exactly two named tasks. These checks establish behavior for the tested sequences. They cannot guarantee every future provider, terminal or host release.

## Why a separate client

The following routes were reviewed on 14 December 2026 against the installed release.

1. **Native dispatch.** The [slash guide](https://learn.chatgpt.com/docs/cli/slash-commands) describes built-ins and queueing. The tagged [composer](https://github.com/openai/codex/blob/rust-v0.172.0-alpha.2/codex-rs/tui/src/bottom_pane/chat_composer/slash_input.rs#L74-L101) validates slash names through [built-ins and enabled service-tier entries](https://github.com/openai/codex/blob/rust-v0.172.0-alpha.2/codex-rs/tui/src/bottom_pane/slash_commands.rs#L113-L159). [Status is allowed while busy](https://github.com/openai/codex/blob/rust-v0.172.0-alpha.2/codex-rs/tui/src/slash_command.rs#L256-L341). [Dispatch](https://github.com/openai/codex/blob/rust-v0.172.0-alpha.2/codex-rs/tui/src/chatwidget/slash_dispatch.rs#L544-L561) calls [add_status_output](https://github.com/openai/codex/blob/rust-v0.172.0-alpha.2/codex-rs/tui/src/chatwidget/status_controls.rs#L217-L293) to create a local history cell and optionally refresh limits. No public registration point for an equivalent arbitrary local callback was found. [Issue 56509](https://github.com/openai/codex/issues/56509) illustrates related demand for deterministic local handlers.
2. **Plugins and events.** [Plugins](https://learn.chatgpt.com/docs/plugins) expose skills and MCP tools. [Hooks](https://developers.openai.com/codex/hooks/) run at lifecycle boundaries. Neither offered a private, synchronous composer callback. Skills can supply model instructions. The tagged [experimental MCP status line](https://github.com/openai/codex/blob/rust-v0.172.0-alpha.2/codex-rs/skills/src/assets/samples/create-statusline/SKILL.md) can read displayed thread state and poll roughly once per second. This is a persistent footer with separate enablement, outside the on-demand design. An optional [Tokko footer](footer.md) was subsequently tested in a controlled stock CLI session.
3. **App Server.** This is the tested approach. [T3 Code's client](https://github.com/pingdotgg/t3code/blob/main/packages/effect-codex-app-server/src/client.ts) illustrates the same protocol boundary. Tokko keeps its snapshot handler in the local client.
4. **Possible upstream change.** A host extension could reserve explicit names after built-in lookup, require user trust, expose a read-only thread snapshot and render an ephemeral local panel with no access to turn submission. Test busy dispatch, queued work, focus, timeout and context isolation before shipping. This is a design proposal. Since the supported App Server route worked, no Codex fork was compiled and no installed binary was altered.
