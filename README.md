# Aleph for Herdr

Track Codex and Claude usage, agent activity and Mac health in [Herdr](https://herdr.dev). The name comes from the tiny sphere in Borges’s *El Aleph*.

<img src="docs/images/status-bar.png" width="339" alt="Aleph status bar showing Codex and Claude session usage, CPU temperature and memory use">

Click the bar to compare session and weekly quotas, see which agents are busy and check system temperatures.

<img src="docs/images/aleph.png" width="556" alt="Aleph dashboard with side-by-side Codex and Claude quotas, an above-pace warning, Toolkit counts and three temperature gauges">

*All screenshots were captured in Herdr 0.1.21 with synthetic data.*

## Install on macOS

Install Herdr and launch it once. You’ll need Node.js 20.6 or later, pnpm 10, jq and Xcode Command Line Tools. From a checkout run

```sh
pnpm install --frozen-lockfile
pnpm run link
pnpm open
```

Installation compiles the local sensor reader. Linking points Herdr at this checkout and replaces any previous Aleph symlink. Use **Show in…** to choose a sidebar, drawer, status bar or tab bar. Run `pnpm run unlink` to remove the link.

**Upgrading an existing linked checkout?** Run `pnpm build` after pulling this update so the sensor reader supports Wi-Fi.

## Customize Aleph

Open **⋯ → Customize…** or **Show in… → Customize…**. Changes save immediately in Herdr and apply across Aleph copies. **Reset to defaults** restores the original layout, bar metrics, Balanced spacing and visible names.

- Toggle sections or use the up and down arrows to reorder them in both the sidebar and dialog. The menu stays available even with every section hidden. Choose Compact, Balanced or Comfortable spacing.
- Pick readings for both bars. The preview uses sample values. Narrow bars keep overflow readings in the tooltip. BAT shows battery charge, Wi-Fi shows download and upload in Mbps, and ACT combines running Codex threads and busy Claude sessions.
- Turn on **Privacy mode** to hide network and Toolkit names, including tooltips and configured defaults. Counts and readings stay visible. This changes presentation only.

<img src="docs/images/customize.png" width="393" alt="Customize Aleph with section visibility and ordering, bar preview, density choices and privacy mode enabled">

## Wi-Fi

By default, the dialog and sidebar show Wi-Fi under System. Visible placements with Wi-Fi selected share local readings of the current connection every five seconds and traffic counters every two seconds. The graphs show the last minute of downloads and uploads, including local transfers. Each graph scales to its own peak, the highest sampled rate in the last minute while visible. This includes traffic from manual tests. Link speed measures the wireless connection to the access point. If macOS hides the network name, hover over Connected for guidance or check Control Center → Wi-Fi.

<img src="docs/images/wifi.png" width="556" alt="Customized system view showing memory pressure, battery life, Wi-Fi signal and separate download and upload graphs">

**Run speed test** uses macOS networkQuality on the Wi-Fi interface. It can saturate the connection and use significant data for up to 30 seconds. Tests only run on click. Idle latency comes from the same test when available. Aleph keeps the latest successful result in memory and clears it on a detected network change. When the name is unavailable, switching networks on the same interface between samples can go undetected.

## How it works

Click a sidebar section heading or focus it and press Enter or Space to fold it. The sidebars share those choices. The dialog keeps every section open. Folded providers keep quota summaries and pause activity checks. Folding System keeps the temperature summary and pauses memory, battery and Wi-Fi reads. Folding Wi-Fi alone keeps connection updates and skips traffic-only checks. Other visible placements can still request those readings. Memory refreshes every 15 seconds in bars that show it and in the open drawer, or every three seconds in an expanded memory card.

In the sidebar and dialog, the white tick marks elapsed time in a five-hour or seven-day quota window. “Above pace” means the displayed share used exceeds the elapsed share assuming even usage. This comparison uses the reported reset time and cannot predict when a limit will be reached. Missing or expired resets and failed Claude reads hide the marker.

The dialog pairs Codex and Claude at widths of 540 logical pixels or more when their summaries fit. It stacks them for errors or additional quota windows. Memory and battery share a row when space permits.

The status and tab bars prioritize session quotas as space shrinks. CX means Codex and CL means Claude. At the smallest widths, hover over the orb for details or click it to open the dialog. Hover over the floating drawer for quota bars and system readings. Its active count combines running Codex threads and busy Claude sessions when both counts are available.

The bars show how much of each provider’s session quota you’ve used. Open the panel to see weekly limits, reset times and current activity. A busy session counts as activity even if the quota reading hasn’t changed.

Aleph reads Codex quotas from local logs. For Claude quotas, it uses your Claude Code sign-in to contact Anthropic. Both providers’ activity counts stay on your Mac. These checks make no model calls.

**[See how Aleph reads Codex and Claude](docs/how-it-works.md)** for sequence diagrams, refresh intervals and reasons a reading may be missing or out of date.

## Other readings and privacy

- **Toolkit** refreshes local skills, MCP entries, plugins and personal agents every minute in expanded views. Filter by provider or select **Both** for exact name matches. Matching names do not guarantee identical content or live connections. Click a category to open it or click again to close it. Counts show totals across providers. Use the filters to narrow the open list, use **+N more** to expand it and hover over names for origins. **Disabled*** means at least one source is disabled. Claude MCP details can include project names.
- **Codex defaults** come from the top level of `$CODEX_HOME/config.toml` (normally `~/.codex/config.toml`). Session overrides may differ. Toolkit reads configured servers and plugins, checks versioned plugin cache manifests and includes standard skill folders from the newest matching enabled installation. Unverified means the expected installation record or manifest was missing. Agent discovery covers Codex config and personal agent files in each provider’s agents directory. Aleph does not scan project directories.
- **System** shows available temperatures, memory and battery. The memory bar shows apps, wired and compressed memory in order, with the remaining space available. Pressure comes from macOS independently of the percentage occupied. Sensor coverage varies by hardware.

Activity, inventory and machine data stay local. Aleph does not start agent daemons. Missing tools, permissions or provider data can leave readings unavailable.

## Contributing

Open a pull request from a topic branch to `main`. Choose a clear title and summarize the change in the description. Both become part of the squash commit. Resolve review threads and wait for **Aleph checks** before merging. CI runs Node.js 24 tests with a pnpm cache on Ubuntu, builds and smoke-tests the sensor reader on macOS, and scans commit history for secrets with Gitleaks. Only PRs limited to `README.md`, `PLAN.md`, Markdown under `docs/` and PNGs under `docs/images/` skip the native job. Other PRs build a universal binary on Intel macOS. Tag pushes run the smoke test on both Intel and Apple Silicon. To check a branch manually, select **Actions → CI → Run workflow**. Herdr validation runs locally.

Run `pnpm test` for synthetic Node tests and `pnpm check` to load the mod in Herdr. Verify both compact and expanded placements. Use synthetic examples in issues and pull requests.

Released under the [MIT license](LICENSE).

Aleph is an independent community mod, not affiliated with or endorsed by Herdr.
