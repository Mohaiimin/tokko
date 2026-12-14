# Install and remove Tokko

Use a trusted copy of Node.js 20.11 or newer with npm. A current LTS release is preferable. The package includes the offline demo. Starting real coding jobs separately requires the relevant agent and its usual sign-in.

## Windows PowerShell

This command installs the latest main branch directly from GitHub. If necessary, install Node LTS first with `winget install --id OpenJS.NodeJS.LTS --exact` and reopen PowerShell.

```powershell
npm.cmd install --global --ignore-scripts https://codeload.github.com/Mohaiimin/tokko/tar.gz/refs/heads/main
```

Check with `tokko.cmd demo`. Use the .cmd launcher if script execution is restricted. If the command is missing, check `npm.cmd prefix --global`. That directory must be on your user PATH. For this session you can run `& (Join-Path (npm.cmd prefix --global) 'tokko.cmd') demo`. A managed Node install may use a custom prefix. Use `npm.cmd root --global` to locate the installed package and its integrations.

Remove it with `npm.cmd uninstall --global --ignore-scripts tokko`.

## Linux

The CLI uses Node built-ins and has no distribution-specific dependencies. Use a compatible build of Node.js for your CPU and system libraries. Check `node --version` and `npm --version` first. Some distribution repositories ship older Node releases. Use a current LTS build if the version is below 20.11.

The following command works in Bash, Zsh and compatible shells. Run it as your ordinary account on distributions such as Ubuntu, Debian and Fedora.

```bash
npm install --global --prefix "$HOME/.local" --ignore-scripts https://codeload.github.com/Mohaiimin/tokko/tar.gz/refs/heads/main
```

Run `tokko demo`. If your PATH omits the destination, run `"$HOME/.local/bin/tokko" demo`. Add `export PATH="$HOME/.local/bin:$PATH"` once to your shell startup file if needed. The package lives in `~/.local/lib/node_modules/tokko`. No root access is required for Tokko.

Remove it with `npm uninstall --global --prefix "$HOME/.local" --ignore-scripts tokko`.

## Install a specific download

For the 0.1.2 preview, download `tokko-0.1.2.tgz` and run the appropriate line from its folder. This installs exactly the attached version even if GitHub main differs.

**Linux**

```sh
npm install --global --prefix "$HOME/.local" --offline --ignore-scripts ./tokko-0.1.2.tgz
```

**Windows PowerShell**

```powershell
npm.cmd install --global --offline --ignore-scripts .\tokko-0.1.2.tgz
```

See the [optional stock Codex footer](footer.md) for setup and removal. Custom status lines require client support. Distribution support for Node alone does not guarantee that a coding agent is available for your platform.

## Verify your copy

The commands above track the moving main branch. For a fixed version, replace the URL with a verified GitHub commit archive URL or a local .tgz package path. For a downloaded release file, compare `Get-FileHash .\tokko-0.1.2.tgz -Algorithm SHA256` or `sha256sum tokko-0.1.2.tgz` to the supplied digest before installing. Repeat the install command to update. Check an existing command with `Get-Command tokko -All` or `type -a tokko` first to avoid replacing an unrelated tool. No package named tokko is required from the npm registry.

The demo should report 60,000 processed and 15,800 added tokens. Try `tokko doctor` in a trusted environment. In a project, run `tokko codex` to start a new thread in the [separate client](codex.md). Stock Codex does not register this command. For Claude use the [mod](claude.md) from the installed package directory. Removing the npm package leaves agent logs, settings and optional project copies intact.
