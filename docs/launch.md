# Launch plan and roadmap

**Current decision**
Keep this release local. Publishing, contacting developers and any pilot require separate authorization. No participant data has been collected. See [the market review](market.md) for the alternatives and the naming risk.

## What to show

Start with a developer's decision. A settings change picked up a legacy migration. Is it safe to continue? Show exactly when the new work became visible and how much usage still has no assigned task. In the synthetic example, 15,800 of 60,000 tokens belong to added work, 26.3%. Another 4,000 are unassigned. Avoid implying that all 15,800 were unnecessary.

Use a short capture with a visible host name and version, a local status check, the running job, then completion. Label synthetic input, a simulated provider and any separate client in the capture itself. Pair it with the offline demo, a redacted report and a direct link to per-host limitations. A parser passing a fixture carries no claim about active turns.

## Order of work

1. **Reliability first.** Reproduce the active-turn checks on ordinary authenticated installations with consent. Prioritize native Windows command launch, terminal restoration, paths with spaces and removal. Repeat on macOS. Record host, model, turn and request counts, time to first visible result and last usage timestamp separately. Verify report privacy independently.
2. **Coverage next.** Exercise schema changes, forks, overlapping work and native task creation with consented local sessions. Store only synthetic reproductions. Measure the share without named ownership. Request a supported private local command surface where the host is missing one.
3. **Friction next.** Test whether users will launch a separate client or load a session-only mod. If the dominant problem is setup, simplify that step before adding another host.
4. **Broaden one integration at a time.** Prefer a host with stable request identifiers, explicit task events and a documented local UI route. Require the same privacy and active-turn evidence as for the first two.

## Feature decisions

| What users need | Best current signal | Effort and risk | Recommendation |
| --- | --- | --- | --- |
| Catch a surprise in the plan | First checklist, subsequent changes, completed and reopened states, added share | Low incremental cost. Rewording can resemble new work. | Lead with the named additions and let users inspect their evidence. |
| Find repeated failure or rereading | Status transitions and tool results where available | Medium. Retrying a flaky test and reading a changed file are often useful. TokenMunim already offers active guards. | Show observed reopenings. Defer automatic waste labels and blocking. |
| Understand a large task | Direct processed usage, peak input, model and cache fields | Low for observed values. High for causal claims across different tasks. | Show raw measurements and advisory budgets. Defer model rankings, exact file attribution and monetary charges. |
| Estimate remaining work | Matched historical plans and outcomes | High. A few unrelated tasks create misleading ranges. estimetry already calibrates estimates. | Defer until comparable consenting projects support an out-of-sample interval check. |
| Continue across sessions | Explicit plan, session identifiers and parent links | Medium. Titles alone merge unrelated work. | Keep separate histories. Explore user-selected links if users repeatedly restart long projects. |
| Explain a scope decision to another person | Redacted local exports and a human explanation | Low for export. Higher for sharing, retention and access controls. | Test manual sharing first. Keep hosting and telemetry out of the release. |

## Owner-approved GitHub launch

- Repeat the name and publisher checks and decide on the repository owner. Retain the private package guard until distribution has explicit approval. Check the Git author, URLs, archive contents, synthetic examples, license and every screenshot.
- Verify a clean clone, offline demo, install, upgrade and removal from a packed artifact on each advertised platform. Run the CI matrix after authorized publication and report only executed jobs. Publish a versioned prerelease with SHA-256 checksums, known gaps and rollback steps using [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository).
- Use a literal repository description such as “Compare a coding agent's first plan with added tasks and locally recorded token usage.” Suggested [topics](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/classifying-your-repository-with-topics) include `codex-cli`, `claude-code`, `token-usage` and `developer-tools`.
- Invite narrowly scoped contributions. Ask for the host version, operating system, expected arithmetic and a synthetic reproduction. Explicitly decline raw transcripts and private reports. Start with a fixture, an accessibility improvement and a Windows verification issue.
- Share a short demo only in communities that permit it and only after owner approval. Ask which decision the added-work section changed. Track voluntary feedback separately from stars and downloads.

## A ten-developer test

With permission, recruit ten people who already run multi-step coding jobs. Include both hosts and subscribers who usually check quota. Ask each participant to try the package without coaching on a normal project. Let them keep the transcript and observe only with consent. Stop recording on request. Keep telemetry off.

| Measure | Proposed threshold | Decision if missed |
| --- | --- | --- |
| Meaningful report on their own work within two minutes | At least 7 of 10 | Fix setup or session selection. |
| Names an addition they would investigate or redirect | At least 5 of 10 | Revisit the problem and compare with their current tool. |
| Returns on a different project or the next week | At least 3 of 10 | Pause expansion and find out why the first use did not recur. |
| Explains what was assigned and what stayed uncertain | Record participants' explanations and discrepancies | Resolve misleading boundaries before sharing or forecasting. |

Compare the same change with a participant's normal workflow, alternating which tool they use first. Record time to identify the addition, false alarms and the resulting decision. An owner-approved second trial could pair an agency lead with a teammate to compare review time on similar work with and without a redacted report. Pursue payment only if a buyer commits to a specific outcome and a bounded pilot.
