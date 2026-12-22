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

- **Toolkit** lists discovered skill folders in `~/.agents/skills`, `$CODEX_HOME/skills`, Claude skills and enabled Claude plugins. Both means the same folder name occurs for both providers. This inventory does not establish activation or identical contents. Hover over the counts for sources. Claude MCP details can include project names. Review these before sharing screenshots.
- **System** shows available temperatures, memory and battery. Sensor coverage varies by hardware.

Activity, inventory and machine data stay local. Aleph does not start agent daemons. Missing tools, permissions or provider data can leave readings unavailable.

## Contributing

Run `pnpm test` for synthetic Node tests and `pnpm check` to load the mod in Herdr. Verify both compact and expanded placements. Use synthetic examples in issues and pull requests.

Released under the [MIT license](LICENSE).
