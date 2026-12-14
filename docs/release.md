# Developer preview 0.1.2

## Reproduce the release

Run these from a clean source checkout using Node 20.11 or newer. The private package flag guards against accidental npm publication. The release archive installs directly. Building consists of packing the reviewed ES modules, bundled synthetic data and local documentation. No dependency install, transpilation or network is needed.

```sh
git status --short
git log --oneline
git remote -v
node --test
node bin/tokko.js demo
node bin/tokko.js demo --redact --markdown
npm pack --ignore-scripts --dry-run
npm pack --ignore-scripts
```

Create a new folder beside the source. Run the following from there. Absolute package paths also work.

```sh
npm install --offline --no-audit --no-fund --ignore-scripts ../tokko/tokko-0.1.2.tgz
./node_modules/.bin/tokko demo
./node_modules/.bin/tokko doctor
./node_modules/.bin/tokko --file ../tokko/fixtures/settings.jsonl --json
./node_modules/.bin/tokko init --apply
node .tokko/bin/tokko.js init --remove
npm uninstall --offline --no-audit --no-fund tokko
```

The local delivery includes a source ZIP, a package and a Git bundle. Use the ZIP to edit without history. To reconstruct the local commit history in a new directory without setting a remote, place the bundle in the current folder and run the following.

```sh
git init -b main tokko
git -C tokko fetch ../tokko-0.1.2.bundle refs/heads/main
git -C tokko merge --ff-only FETCH_HEAD
```

## Local checks

- [x] Inspect tracked files and package allowlist for secrets, personal logs, generated mod files, local paths and unintended assets. Use the neutral local Git identity. The local build does not require hosted CI, credentials or telemetry.
- [x] Linux x64, Node 20.11.1 and 24.22.3. Run core tests including the 60,000-token example, corrected counters, rotation, discovery, control characters, budgets and staged removal. Run the POSIX terminal restoration check separately.
- [x] Run real Codex and Claude clients with disposable configurations and loopback providers. Inspect later requests and activity separately. Record additional host probes, [timings and limits](compatibility.md).
- [x] Read back the package, exercise offline installation outside the repository, parse machine output, test a path with spaces and UTF-8, repeat setup, remove and verify the executable disappears.

## Remaining verification

- [ ] Test native Windows launch through the source shim and npm shim, path casing, console width, keyboard restoration, file locks and host executable discovery. The Windows resolution tests simulate native and official npm paths.
- [ ] Repeat on macOS. Review the GitHub Actions results for each target after pushing.
- [ ] Obtain consent for authenticated provider testing and a first-use study. Recheck provider log schemas, privacy, normal queue behavior and cold start on large histories.
- [ ] Resolve naming risk and recheck the registry. Review changelog, MIT attribution, archive contents and hashes. Keep npm publication and outreach separate from the GitHub release.
