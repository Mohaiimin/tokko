# Install and remove Tokko

Use a trusted copy of Node.js 20.11 or newer with npm. A current LTS release is preferable. The package includes the offline demo. Starting real coding jobs separately requires the relevant agent and its usual sign-in.

## Windows PowerShell

Run this in the folder containing the downloaded package. If necessary, install Node LTS first with `winget install --id OpenJS.NodeJS.LTS --exact` and reopen PowerShell.

```powershell
npm.cmd install --global --ignore-scripts --no-audit --no-fund .\tokko-0.1.1.tgz
```

Check with `tokko.cmd demo`. Use the .cmd launcher if script execution is restricted. If the command is missing, check `npm.cmd prefix --global`. That directory must be on your user PATH. For this session you can run `& (Join-Path (npm.cmd prefix --global) 'tokko.cmd') demo`. A managed Node install may use a custom prefix. Use `npm.cmd root --global` to locate the installed package and its integrations.

Remove it with `npm.cmd uninstall --global --ignore-scripts tokko`.

## Fedora Bash

If needed, install Node and npm first with `sudo dnf install nodejs npm`. Run this from the download folder as your ordinary account.

```bash
npm install --global --prefix "$HOME/.local" --ignore-scripts --no-audit --no-fund ./tokko-0.1.1.tgz
```

Run `tokko demo`. If your PATH omits the destination, run `"$HOME/.local/bin/tokko" demo`. Add `export PATH="$HOME/.local/bin:$PATH"` once to your shell startup file if needed. The package lives in `~/.local/lib/node_modules/tokko`. No root access is required for Tokko.

Remove it with `npm uninstall --global --prefix "$HOME/.local" --ignore-scripts tokko`.

## Verify your copy

Compare `Get-FileHash .\tokko-0.1.1.tgz -Algorithm SHA256` or `sha256sum tokko-0.1.1.tgz` to the supplied digest before installing. Updating uses the same command with the newer archive. Check an existing command with `Get-Command tokko -All` or `type -a tokko` first to avoid replacing an unrelated tool. No package named tokko is required from the npm registry.

The demo should report 60,000 processed and 15,800 added tokens. Try `tokko doctor` in a trusted environment. In a project, run `tokko codex` to start a new thread in the [separate client](codex.md). Stock Codex does not register this command. For Claude use the [mod](claude.md) from the installed package directory. Removing the npm package leaves agent logs, settings and optional project copies intact.
