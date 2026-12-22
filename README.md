# Aleph for Herdr

See Codex and Claude usage, installed skills and Mac health in the [Herdr](https://herdr.dev) desktop app. The name comes from the tiny sphere in Borges’s *El Aleph*.

<img src="docs/images/status-bar.png" width="414" alt="Aleph status bar showing Codex and Claude usage, CPU temperature and memory">

<img src="docs/images/aleph.png" width="480" alt="Expanded Aleph panel showing session and weekly quotas, agent activity, installed skills and the start of system readings">

*Both views use synthetic data. Click the bar to open the panel.*

## Install on macOS

Install Herdr and launch it once. You’ll need Node.js 20.6 or later, pnpm 10, jq and Xcode Command Line Tools. From a checkout run

```sh
pnpm install --frozen-lockfile
pnpm run link
pnpm open
```

Installation compiles the local sensor reader. Linking points Herdr at this checkout and replaces any previous Aleph symlink. Use **Show in…** to choose a sidebar, drawer, status bar or tab bar. Run `pnpm run unlink` to remove the link.

## How it works

The bars show how much of each provider’s session quota you’ve used. Open the panel to see weekly limits, reset times and current activity. A busy session counts as activity even if the quota reading hasn’t changed.

Aleph reads Codex quotas from local logs. For Claude quotas, it uses your Claude Code sign-in to contact Anthropic. Both providers’ activity counts stay on your Mac. These checks make no model calls.

**[See how Aleph reads Codex and Claude](docs/how-it-works.md)** for sequence diagrams, refresh intervals and reasons a reading may be missing or out of date.

## Other readings and privacy

- **Toolkit** refreshes local skills, MCP entries, plugins and personal agents every minute in expanded views. Filter by provider or select **Both** for exact name matches. Matching names do not guarantee identical content or live connections. Click a category to open it or click again to close it. Counts show totals across providers. Use the filters to narrow the open list, use **+N more** to expand it and hover over names for origins. **Disabled*** means at least one source is disabled. Claude MCP details can include project names.
- **Codex defaults** come from the top level of `$CODEX_HOME/config.toml` (normally `~/.codex/config.toml`). Session overrides may differ. Toolkit reads configured servers and plugins, checks versioned plugin cache manifests and includes standard skill folders from the newest matching enabled installation. Unverified means the expected installation record or manifest was missing. Agent discovery covers Codex config and personal agent files in each provider’s agents directory. Aleph does not scan project directories.
- **System** shows available temperatures, memory and battery. Sensor coverage varies by hardware.

Activity, inventory and machine data stay local. Aleph does not start agent daemons. Missing tools, permissions or provider data can leave readings unavailable.

## Contributing

Open a pull request from a topic branch to `main`. Choose a clear title and summarize the change in the description. Both become part of the squash commit. Resolve review threads and wait for **Aleph checks** before merging. CI builds the sensor reader and runs the tests on macOS with Node.js 24. Herdr validation runs locally.

Run `pnpm test` for synthetic Node tests and `pnpm check` to load the mod in Herdr. Verify both compact and expanded placements. Use synthetic examples in issues and pull requests.

Released under the [MIT license](LICENSE).
