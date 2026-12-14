# Is the scope change worth interrupting the agent?

**Recommendation on 14 December 2026**
Run a small open-source experiment. Keep the service budget at zero. Developers already have good ways to count tokens, see limits and track plans. The question worth testing is whether someone can spot a consequential addition early enough to redirect a long task, then repeat that check on another project.

Consider a settings change that turns into a configuration migration. A freelancer may need to ask for a decision before shipping. A developer running two agents needs to identify the right one quickly. An engineering lead may want evidence for a review. A discovery can be necessary or valuable. The person reading the report decides what to do about it.

## What people can already use

Sources below are first-party documentation and public repositories checked on 14 December 2026. GitHub searches covered [per-task usage](https://github.com/search?q=%22per-task%22+tokens+claude&type=repositories), [unplanned work](https://github.com/search?q=unplanned+%22Claude+Code%22&type=repositories), [scope drift](https://github.com/search?q=%22scope+drift%22+%22Claude+Code%22&type=repositories), [mods](https://github.com/search?q=%22claude+code+mod%22+token&type=repositories) and [Codex monitors](https://github.com/search?q=codex+monitor+tokens&type=repositories). This sample cannot establish uniqueness.

| Existing choice | Why someone would choose it | Consequence for Tokko |
| --- | --- | --- |
| [Codex commands](https://learn.chatgpt.com/docs/developer-commands) and [Claude Code usage](https://code.claude.com/docs/en/costs) | Codex documents session status, account token activity, title progress and configurable footer fields. Claude's usage screen includes session tokens and subscription information. | Keep native status intact. A user who only needs remaining quota can stop here. |
| [ccusage](https://github.com/ccusage/ccusage/tree/main/apps/ccusage) | Multi-agent daily, monthly, session and JSON reports. Offline pricing available. | Support familiar accounting and exports. A standalone totals table offers little reason to switch. |
| [CodeBurn](https://github.com/getagentseal/codeburn/blob/493da28b86b081233025eb6e0b2e3fd332762b7f/README.md) | Reports branch and project spend, delegated work, and 13 deterministic task categories. Branch coverage depends on the host. | One feature per branch can already proxy feature spend. Within-branch additions are the more useful test. |
| [Agent Taskboard](https://github.com/YohanGarcia/agent-taskboard/blob/d6d95c6fbc44dd657648d7d2116104a313c33f67/README.md#known-limits) | Closest Claude board. Mirrors plan mode and TodoWrite, tracks checks, agents, task tokens and history. Light mode skips the prompt, extra tools and guard. | Its authors still list missing TaskCreate/TaskUpdate mirroring and request-finish attribution. Test removed work, simultaneous tasks and activity before a switch. |
| [estimetry](https://github.com/aleksei-shvets/estimetry/blob/fbd991a9e80129e65ced5db3cc8cfb4831a51858/README.md) | Strong cross-host substitute. Preserves the original estimate and revisions, measures agent and human time, records extra work, reads Claude and Codex usage, and calibrates future estimates. | People willing to use hooks and explicit estimates already have a strong option. Test the convenience of reconstructing a baseline from existing events. |
| [Token Cost](https://github.com/peiris/token-cost), [Session Watcher](https://github.com/machinataph-hash/session-watcher#tasks-and-mark_task) and [TokenMunim](https://github.com/PiyushSinha-9/tokenmunim) | Respectively offer a Claude Stop-hook history, a pane with explicit task markers and per-request detail, and per-task budgets with blocking controls. | Evaluate low-friction, local, advisory scope checks. Keep control decisions with the user. |
| [abtop](https://github.com/graykode/abtop), [CodexBar](https://github.com/steipete/CodexBar), [Orchvia](https://github.com/masonlee39/orchvia) and [Spotter](https://github.com/DevAyar/spotter) | Cover multi-session monitoring, account limits, orchestration with task accounting, and Claude scope review respectively. | Operators who need persistent oversight or approval gates may prefer them. |
| A checklist prompt and a local script | A prompt can ask the agent to maintain a plan. A short script can sum a known schema. | The hard parts are preserving old states, matching the invoking session, reconciling caches and repeated counters, and keeping the readout out of future prompts. |

## What we tested locally

These checks used isolated synthetic inputs on Linux x64, Node 24.22.3, and no user logs or model calls. Other entries above are documentation comparisons. The tests exercise the named components only.

| Component and method | Observed result |
| --- | --- |
| [Agent Taskboard pure logic](https://github.com/YohanGarcia/agent-taskboard/blob/d6d95c6fbc44dd657648d7d2116104a313c33f67/hooks/logic.ts) loaded directly with Node. Applied TodoWrite snapshots via `itemsFromTodos` and `boardFromNative`. Started A, B, C, attached usage to A via `withTask` and `addUsage`, then reordered to D, C, B, A. | A retained its usage. Two active rows selected the first as `activeId`. Removing A dropped its 150 units from the current `historyEntryOf` projection. The helpers count fresh input 100, cache creation 30 and output 20 in `billableOf`, recording the 900 cache reads separately. This comparison excludes UI and persistence behavior. |
| [ccusage 20.1.3](https://github.com/ccusage/ccusage/releases/tag/v20.1.3) Linux binary with verified registry integrity. Ran `ccusage claude session --offline --no-cost --json` with CI and DO_NOT_TRACK enabled against one synthetic assistant record containing TodoWrite and those same four usage fields. | 1,050 processed tokens. Repeating the same message and request IDs with output corrected from 20 to 35 yielded 1,065. The session report handled corrections well. No IP socket use appeared in the network syscall trace. |
| [estimetry 0.3.2](https://registry.npmjs.org/estimetry/0.3.2) installed with scripts disabled in a temporary project and isolated home. Used Claude setup with flow and sharing set to none, no Git hook or trust changes. Created a one-part 1 / 2 / 3 hour estimate, started the task and recorded a 20-minute migration via `emt extra`. | Status showed one additional item and zero measured time. A second `estimate save` was refused and directed us to revision. This confirms explicit extra work and a protected estimate. We did not run its hooks in an active session. |

The most defensible trial combines a frozen original list, a visible distinction between added and reopened work, conservative unassigned usage, and a private session check where supported. See the host evidence before promising that last step. Cached input makes “processed” very different from cost. A report can explain what to investigate. An invoice needs separate commercial evidence.

## Reasons to stop or redirect

- A provider could bundle per-task history, spending and plan changes into its existing status view. Invest in supported adapters and a portable reconciliation method before spending time on charts, quota countdowns or cost catalogs.
- A custom client is real friction. If users stay in stock Codex, measure demand for read-only exports independently. An attractive demo cannot establish repeated use.
- Sparse plans and ambiguous concurrency can make most usage unattributed. If users cannot validate the boundaries, improve evidence or reduce the product to a request history.
- If an existing tool catches the same additions as quickly with equal trust, recommend it or contribute the missing calculation upstream. If users only check monthly spend, point them to ccusage.
- Agencies might pay to reduce time spent reconciling scope with clients. Engineering leads might pay to reduce late interventions. Measure minutes saved per review and decisions changed using redacted, manually shared reports. Require a named buyer and a concrete pilot before considering team infrastructure.

No customer interviews, outreach, published release, telemetry or willingness-to-pay evidence informed this decision. Public stars and download counts cannot establish retention. The [launch plan](launch.md) defines a small test that could change the recommendation.

## Name check

Keep **Tokko** locally. Before release, resolve potential confusion with the [Tokko Broker developer platform](https://developers.tokkobroker.com/), a [Tokko MCP integration for Claude](https://github.com/jeanpaulcrb/tokko-mcp-server) and [existing repositories](https://github.com/search?q=tokko+in%3Aname&type=repositories) including [a Rails commerce product](https://github.com/omkz/tokko). npm also hosts [similarly named scoped components](https://registry.npmjs.org/@quintoandar-tokko%2Fjopijs/latest).

The exact [npm](https://registry.npmjs.org/tokko), [PyPI](https://pypi.org/pypi/tokko/json), [Cargo sparse index](https://index.crates.io/to/kk/tokko), [RubyGems](https://rubygems.org/api/v1/gems/tokko.json), [Homebrew formula](https://formulae.brew.sh/api/formula/tokko.json) and [cask](https://formulae.brew.sh/api/cask/tokko.json) lookups returned HTTP 404 on the review date. The direct crates.io API returned 403. No `tokko` command was on this Linux PATH. A missing key confers no registration rights, trademark clearance or protection from future collisions. Repeat the checks on release day, review the chosen owner namespace and confirm publisher identity before recommending a registry install.
