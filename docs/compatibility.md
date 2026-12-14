# Host compatibility · local preview

All active-turn measurements use Linux x86-64 and Node 24.22.3. Real clients, real local commands and real terminal rendering were driven by synthetic loopback responses. Model names below are protocol labels only. No authenticated hosted session or real provider billing was tested. Version detection means PATH discovery by doctor or a direct local version check. **V** verified within the experiment, **P** partial, **X** unsupported on this route, **?** untested. A parser test alone cannot establish a busy-turn result.

| Client and mode | Detect | Tokens | Context | Tasks | Slash | Busy | Subagents | History |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [Stock Codex 0.172.0-alpha.2](codex.md), rollout reader | V | V | P | P | X | X | P | V |
| [Codex App Server, same binary](codex.md), separate client | V | V | P | P | V | V | X | P |
| [Claude Code 2.1.346](claude.md), transcript reader | V | V | P | V | X | X | P | V |
| [Claude Code 2.1.346](claude.md), immediate mod | V | V | P | V | V | V | X | P |
| [Pi 1.10.0](hosts.md), extension | V | V | P | P | V | V | ? | P |
| [Oh My Pi 19.6.0](hosts.md), extension | V | P | P | P | V | V | ? | P |
| [OpenCode 1.19.6](hosts.md), TUI plugin | V | P | P | P | V | V | ? | P |

[Secondary compatibility and sources](hosts.md) cover the specific models, Gemini CLI, Copilot CLI, Cursor, Warp and T3 Code. The shell reader does not add a command to any host. Subagent history requires explicit logs and common IDs to rule out duplicates. History in an in-session view is limited to the loaded thread. Context is approximate everywhere. Exact active-task attribution is unverified. Native Windows, macOS, hosted CI and other host versions remain untested.

## Acceptance evidence

- **Codex** with a gpt-5.4 label. The stock command was rejected during execution. The App Server client used the thread it created. Two concurrent clients in one project kept distinct totals. A deliberate queued message was preserved. All three requests in each original turn completed. In the [recorded run](capture.md), all seven active checks showed text within 5.6 ms. The previous sample was about 1.2 s old during the tools. [Separate test results and limitations](codex.md) include the dispatch trace and approval policy.
- **Claude Code** with a claude-sonnet-4-6 label. Immediate temporary band, exact transcript, real native tasks, repeated blocks and tool usage. The full snapshot appeared 138 ms after Enter during an eight-second sleep, with a 331 ms old usage sample. The stream check took 208 ms. The six expected requests completed. Two simultaneous Claude terminals in one directory showed distinct readings during their jobs (16,625 and 31,625), then refreshed to 22,950 and 43,950. A separate paired test preserved a queued user message.
- Both tests inspected subsequent model inputs for report signatures as well as checking request counts. These controls cover known markers and the observed requests. They cannot prove privacy in all versions or configurations.
- The CLI accepts logged data without a host installed. The core tests use synthetic files. [Performance and independent review](performance.md) report separate workloads.
