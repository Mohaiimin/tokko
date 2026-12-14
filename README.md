# Tokko

**Your agent had three tasks. Now it has five. Where did the tokens go?**

Tokko keeps the first plan visible and measures the work added since. It reads local coding-agent events, labels uncertain attribution and shows a dated snapshot while a task is still running. MIT · Node 20.11+ · developer preview · zero runtime dependencies.

## Install in one command

With Node.js 20.11+ and npm installed, run one command from any folder. npm fetches the current main branch directly from GitHub. You do not need Git, a separate download or a GitHub release.

**Windows PowerShell**

```powershell
npm.cmd install --global --ignore-scripts https://codeload.github.com/Mohaiimin/tokko/tar.gz/refs/heads/main
```

**Linux (Ubuntu, Debian, Fedora and other distributions)**

```bash
npm install --global --prefix "$HOME/.local" --ignore-scripts https://codeload.github.com/Mohaiimin/tokko/tar.gz/refs/heads/main
```

On Linux, the command installs into your user account. If `tokko` is missing from your PATH, run `"$HOME/.local/bin/tokko" demo`. A compatible Node.js build and npm are required. The optional integrations also need compatible agent software.

Run `tokko demo` to check it. PowerShell users can run `tokko.cmd demo` if scripts are restricted. See [setup, PATH and removal](docs/install.md). Tokko's core reads local logs and sends no telemetry.

![Tokko demo with three planned tasks, two added tasks, and 15,800 of 60,000 tokens attributed to additions](docs/tokko-demo.png)

## Use Tokko in stock Codex

The optional [Tokko status line](docs/footer.md) shows the displayed thread’s progress, tokens and estimated added usage directly in the stock Codex terminal. It needs the experimental Custom status line feature. For an on-demand `/tokko` panel use the separate client below.

## During an actual shell timer

Condensed [terminal capture](docs/capture.md) from a real Codex App Server process using the **separate Tokko client** and a scripted local provider. No paid inference. One ordinary follow-up was already queued.

```text
working › /tokko tasks
TOKKO  codex / working                         1,230 tokens
Now  Check timer                                          0
Progress                                        1 of 2 done
Original plan
✓ Prepare timer                                           0
+ Added after the plan
› Check timer                                             0
Unassigned                                            1,230
/tokko tasks · /close · Working · queued 1

working › /close
Timer finished.
Confirmed.
ready › /tokko
TOKKO  codex / session                        12,300 tokens
Planned  2,460                         Added  8,610 (70.0%)
Request-only  0                           Unassigned  1,230
```

The first request produced the plan. Its 1,230 tokens have no earlier owner. The next usage sample arrived after the timer finished. A status check never forces a refresh from a model.

## Try it offline

From the extracted source folder, run one command. No account, network or installation needed.

```sh
node bin/tokko.js demo
```

On Windows use `.\tokko.cmd demo` or the same Node command. The synthetic settings project has **40,200 planned**, **15,800 added** and **4,000 unassigned** tokens. That makes 60,000 processed, 26.3% added, with two of five tasks done. Added work may be necessary. Usage cannot establish its value.

```sh
node bin/tokko.js --help
node bin/tokko.js doctor
node bin/tokko.js tasks --project ../my-app
node bin/tokko.js watch --project ../my-app
node bin/tokko.js --file fixtures/settings.jsonl --redact --markdown
node --test
```

See [the shell guide](docs/cli.md) for a fixed Markdown plan, selection, budget exit codes, keys and reversible setup. Inspect a [redacted report](docs/example.md) or [JSON example](docs/example.json). Run `node bin/tokko.js init` to preview project staging. Use `init --apply` and `init --remove` only in the project you select. No host settings are edited. If Claude generates typings in a staged copy, follow [these removal steps](docs/claude.md#trust-and-removal).

## Ask during a job

Once installed, run `tokko codex` in your project for the separate Codex client. To use the source paths below, launch from a project next to the extracted folder named `tokko`. Each host uses its own configuration and permissions for ordinary work. Confirm the extension is loaded before entering a command. These are local integrations.

| Host | Launch or select | Dismiss |
| --- | --- | --- |
| [Codex App Server](docs/codex.md) | `node ../tokko/bin/tokko.js codex` starts a new thread in a separate client | `/close`, then `/exit` when idle |
| [Claude Code](docs/claude.md) | `claude --plugin-dir ../tokko/integrations/claude` | `/tokko close`, omit the flag next time |
| [Pi and Oh My Pi](docs/hosts.md) | Load the corresponding session extension with `-e` | `/tokko close` |
| [OpenCode](docs/hosts.md) | Load the TUI plugin in an isolated config | Close the dialog |

Type `/tokko` for the current snapshot. Try `/tokko tasks` for changes and evidence, or `/tokko tokens` for cache and model detail. OpenCode has separate palette entries such as `/tokko-tasks`. **Stock Codex 0.172.0-alpha.2 rejects /tokko.** Its built-in /status remains intact. The custom client declines interactive approval requests and lacks some stock features. For an existing stock thread use the shell reader with its exact log. [See measured compatibility](docs/compatibility.md).

For agents without task events, explicitly ask the agent to follow the project-relative [recording skill](skills/tokko/SKILL.md) during ordinary work. To enable via project skills in Codex, copy its folder into an unused `.agents/skills/tokko/` and restart the session. Remove only the copy you added. In Claude avoid a same-name skill alongside the mod. The optional instructions affect ordinary model context. They do not implement a private command.

## Local package

To install the packaged 0.1.2 preview directly, replace the GitHub URL above with the path to the downloaded .tgz archive. An alternative is an isolated local directory. From a folder containing the artifact, run the following. Substitute `.\node_modules\.bin\tokko.cmd` on Windows.

```sh
npm install --offline --ignore-scripts --no-audit --no-fund ./tokko-0.1.2.tgz
./node_modules/.bin/tokko demo
npm uninstall --offline --no-audit --no-fund tokko
```

Use a verified release file. There is [existing developer-tool overlap](docs/market.md). A bare `npm install tokko` may fetch unrelated code.

## What the numbers mean

A task is observable only when recorded. Silent discoveries stay invisible. Without a plan, Tokko groups work by user request. A supplied checklist remains fixed within each session. A TaskCreate-only stream starts at the first creation. Inferred ownership can be wrong when events arrive late. Project totals sum separate sessions. The latest context estimate covers one request, and cached processing still counts. The tool never cancels jobs or estimates charges.

- [Accounting and architecture](docs/architecture.md) · [File discovery and recovery](docs/files.md) · [Privacy](docs/privacy.md)
- [Performance](docs/performance.md) · [Release process](docs/release.md) · [Checklist](CHECKLIST.md) · [Contributing](CONTRIBUTING.md)
- [Market assessment](docs/market.md) · [Launch strategy and roadmap](docs/launch.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
