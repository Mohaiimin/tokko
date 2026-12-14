# Tokko inside stock Codex

Use this optional footer if your Codex CLI offers **Custom status line** in `/experimental`. It replaces the current footer until you select the default provider again. Stock `/status` remains available. The private `/tokko` panel still requires the [separate client](codex.md).

Run the following once from the trusted Tokko checkout. Pick a stable directory because Codex stores an absolute path. Check `codex mcp list` first to avoid replacing a server named tokko-footer.

**PowerShell**

```powershell
codex mcp add tokko-footer -- node "$PWD\integrations\codex\tokko-footer.mjs"
```

**Bash**

```bash
codex mcp add tokko-footer -- node "$PWD/integrations/codex/tokko-footer.mjs"
```

If you prefer a global npm installation of this revision, use the installed script instead. Check it exists before registering. Windows usually stores it under `(npm.cmd root --global)\tokko\integrations\codex\tokko-footer.mjs`. Linux with a user prefix uses `~/.local/lib/node_modules/tokko/integrations/codex/tokko-footer.mjs`.

1. Start Codex, open `/experimental`, enable **Custom status line**, and restart Codex.
2. Start a new conversation. Open `/statusline`, choose **Choose a status line provider**, then **Tokko**. Some builds and managed clients may lack the feature.
3. Check the footer during a task. If missing, inspect the server path, running Node version and F2 warnings. For a nondefault CODEX_HOME that is not forwarded, append two arguments to the registration command, the absolute Tokko checkout path and the absolute Codex home path.
4. To remove, choose the default provider in `/statusline`, then run `codex mcp remove tokko-footer` in a shell and restart Codex.

## What it reads

The [experimental MCP protocol](https://github.com/openai/codex/blob/rust-v0.177.4/codex-rs/skills/src/assets/samples/create-statusline/SKILL.md) sends the displayed thread state to the local process. This snapshot can include account and project metadata. The provider uses the thread ID, agent state and usage. No network requests, persistence, task names or prompts. Like other MCP registrations, the tool definition can be visible to the agent. The tool call returns only a static help message.

The agent state, cumulative tokens and context percentage come from Codex when available. Done count and estimated added tokens come from Tokko's local ledger. The reader checks both the standard rollout filename suffix and the session ID. It never picks the newest session. A missing log or a missing plan is labeled. The partial indicator can mean stale or differing counters, a pending read or a log warning. The footer refresh is controlled by Codex, typically about once a second. Task attribution can lag a running command.

## Verification

The stock Linux CLI 0.172.0-alpha.2 rendered the footer during a four-second command on a disposable project. A loopback provider supplied synthetic usage. The original turn completed with three agent requests and a separate title request. No report signatures were detected in subsequent requests. No hosted provider, Windows or macOS session was tested. The bundled Node test checks exact thread selection and output isolation. Other versions may differ.
