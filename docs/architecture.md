# How a snapshot is built

Tokko runs as a local Node 20.11+ ES module. Each snapshot is a deterministic replay of selected records. The shell and client share the accounting and rendering path. Only the agent host can start inference. Standalone reports use no network, API key, model, database or background service.

| Layer | Responsibility |
| --- | --- |
| src/files.js | Bound reads to known stores or requested files. Match recorded metadata. Retain partial lines until complete and group resumed fragments. |
| src/adapters.js and integrations/secondary/adapter.js | Reduce host records to usage, plan, task, user-turn, model, compaction and tool events. Discard irrelevant content. |
| src/tasks.js | Freeze membership, resolve stable identities, track states, link dependencies and record ambiguous transitions. |
| src/ledger.js | Reconcile cumulative and request usage. Attribute once, compare budgets, redact fields and validate totals. |
| src/render.js | Render text, terminal color, fenced Markdown or JSON without consulting the host. |
| src/cli.js and src/setup.js | Validate commands, poll live sources, select views, inspect tools and stage an optional local copy. |
| integrations | Keep command handling and focus inside the owning client. The Codex client passes events directly. Claude launches one local reader with the precise transcript path. |

## Technology choice

| Candidate | Strength | Cost for this release |
| --- | --- | --- |
| Rust | Native startup, efficient bounded I/O, mature TUI libraries | Per-platform build and distribution. JS bridges remain necessary for several hosts. |
| Go | Single executable and portable terminal tools | Another language and binary matrix alongside the mod and extension code. |
| TypeScript | Strong protocol types and good editor support | Needs a build or extra runtime support at the Node 20 floor. |
| Python | Standard JSON tooling and fast prototyping | Less uniform Windows interpreter setup and another boundary for JavaScript hosts. |
| Node ESM | One implementation for CLI, App Server, Pi and OpenCode. Built-in streams, child processes and tests. npm creates local launchers. | Process startup and heap overhead. Large selections require replay and mod reads incur cold starts. |

We tested local Node invocation inside Claude and the App Server protocol before building the full replay path. The mod itself uses the host sandbox and calls the Node CLI by argument vector. The package has zero runtime dependencies. Performance figures are for the chosen implementation only. Revisit a native reader if measured replay time or memory blocks adoption.

[GitHub CLI](https://github.com/cli/cli) informed separate scriptable output, [Glow](https://github.com/charmbracelet/glow) the distinction between snapshots and a navigable reader, [Lazygit](https://github.com/jesseduffield/lazygit) visible shortcuts, [btop](https://github.com/aristocratos/btop) compact contextual bars and [Bubble Tea](https://github.com/charmbracelet/bubbletea) separating state from terminal drawing. A single active task, four usage buckets and a dated sample take priority. There is no animation. ASCII and color are independent.

## Accounting contract

- Processed tokens equal request input plus output. Codex cached input and reasoning are subsets. Claude ordinary input, cache read and cache creation are disjoint in the tested schema. A missing breakdown stays unknown. Component totals reflect available fields. Provider charges, rate limits, quota, and remaining work cannot be inferred from this number.
- Codex reads rollout token_usage_record, event_msg.token_count, turn_context and update_plan function calls. App Server events use a separate camelCase mapping. Match a response ID and its cumulative echo, retain one corrected request and deduplicate repeated counters. Reconcile an anonymous echo against an immediately preceding identical request when a named record omitted its cumulative reading. Without stable IDs an identical request can be ambiguous. An observed drop begins a new counter segment with a warning. Unexplained prior usage and jumps go to unassigned. A reset that never falls below the previous reading is indistinguishable from growth. Interleaved old counters, copied partial histories and missing fields can defeat reconciliation.
- Claude assistant blocks sharing a message ID update one request. TaskCreate waits for a matching returned ID. TaskUpdate uses that ID and ignores an observed failed result. TodoWrite supplies a full list. Calls whose results have not arrived can show tentative state. No host-level completion automatically closes a task.
- A checklist supersedes inferred membership. It is applied separately to each selected session. Otherwise the first nonempty full snapshot sets the baseline. An incremental TaskCreate stream has no complete-plan signal. The first creation is the provisional baseline and later items count as additions. Supply a checklist if several initial creations belong together. Titles match by case and normalized whitespace, with occurrence order for duplicates. Preserve IDs on rename. A title-only rename may be a removal and discovery. The JSON preserves original titles and transitions, including reopenings. Removed tasks keep historical usage and leave the progress denominator. A discovery keeps its added flag.
- Charge an observed request to the single active task at its start when known. Claude usage precedes its task updates. Codex plan and marker events can precede their corresponding usage, so retain the previous owner for that reading. Event ordering remains a heuristic. One board per session prevents cross-session title merges. A task row counts its direct charges. Parent and child are never summed again as a separate subtotal. Simultaneous owners, pre-plan usage and gaps stay unassigned. Sessions without a plan group usage by observed user request and default to neutral titles. Without prompt boundaries a fallback group may span multiple calls.
- The ledger enforces **planned + added + request-only + unassigned = processed**. Added share uses every processed token. Progress counts completed named items among retained items. Known response IDs are deduplicated across primary-host parent and child logs. Anonymous copies and forks can overlap. The agents view covers only observed sessions and relationships. It cannot enumerate all running workers.
- Latest input divided by a known window is approximate. Prefer the recorded capacity, then the supplied fallback. The sample timestamp is the logged time or App Server receipt time. Project context refers to one latest request. Peak input includes shared material. Compaction may reduce occupancy while totals keep rising. Tool byte counts measure available serialized content and cannot indicate how much a model retained. Model groupings use recorded labels. No inference from a filename, Git change or token spike is performed.

See [discovery](files.md), [privacy](privacy.md), [performance](performance.md) and [future work](launch.md).
