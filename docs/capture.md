# Two tasks, one running timer

**Real terminal capture with scripted local model replies.** Codex 0.172.0-alpha.2 on Linux, using the separate Tokko client. The synthetic provider supplied assistant markers and usage. The agent actually ran a shell timer. These are selected panels from a repeat of [the acceptance test](../test/live-codex.py), with terminal controls and repeated frames removed. The first panel appeared during generation and the next during the tool. The tester deliberately queued one ordinary follow-up between them.

```text
working › /tokko
TOKKO  codex / working                                                                  1,230 tokens
Now  Prepare timer                                                                                 0
Progress                                                                                 0 of 1 done
Planned  0                                                                           Added  0 (0.0%)
Request-only  0                                                                    Unassigned  1,230
Latest input                                                      1,200 / 258,400  ~0.5%  ░░░░░░░░░░
Updated  2026-12-14 00:17:28 UTC
Task attribution is estimated.
/tokko tasks · /close · Working · queued 0
working › /tokko tasks
TOKKO  codex / working                                                                  1,230 tokens
Now  Check timer                                                                                   0
Progress                                                                                 1 of 2 done
Planned  0                                                                           Added  0 (0.0%)
Request-only  0                                                                    Unassigned  1,230
Latest input                                                      1,200 / 258,400  ~0.5%  ░░░░░░░░░░
Updated  2026-12-14 00:17:28 UTC

Tasks                                                                            TOKENS   PEAK INPUT
Baseline  assistant markers · observed
Original plan
✓ Prepare timer                                                                        0           ?
  assistant markers
+ Added after the plan
› Check timer                                                                          0           ?
  assistant markers
○ pending  › active  ! blocked  ✓ done  Ⅱ paused  − removed
Estimated attribution. Each row counts direct usage once.
/tokko tasks · /close · Working · queued 1
```

The command completed in a 4.102 s tool round trip. The queued prompt then ran once. The last recorded task remains active because the agent never marked it done.

```text
ready › /tokko
TOKKO  codex / session                                                                 12,300 tokens
Now  Check timer                                                                               8,610
Progress                                                                                 1 of 2 done
Planned  2,460                                                                  Added  8,610 (70.0%)
Request-only  0                                                                    Unassigned  1,230
Latest input                                                      4,800 / 258,400  ~1.9%  ░░░░░░░░░░
Updated  2026-12-14 00:17:33 UTC
Task attribution is estimated.
/tokko tasks · /close · Idle · queued 0
```

The first 1,230 tokens generated the plan. There was no prior owner. The next request produced the switch to Check timer and belongs to Prepare timer. The final two requests used the last active task. The report displayed the previous sample while the command ran, about 1.2 seconds after the provider emitted it. Across seven busy invocations on two clients, first text arrived in 0.8–5.6 ms. In this run the second session finished at 12,780 tokens. No report signatures appeared in the provider inputs. See [the integration notes](codex.md) for an independent run and the limits of the evidence.
