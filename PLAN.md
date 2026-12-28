# Aleph

## M17 — Herdr gallery listing

- [ ] Make a copied mod folder work without the repository's npm packages or a separate sensor build.
- [ ] Add RECIPE.md and preview.png, then the herdr-mod topic once the owner approves listing.

## M16 — v0.1.0 release

- [x] Verify the README install from a fresh clone with an isolated Herdr home.
- [x] Set the version to 0.1.0 and write the release notes.
- [ ] Complete the live placement and keyboard checks left open in M11 and M9.
- [ ] Tag v0.1.0 after owner approval, wait for the Intel and Apple Silicon builds, then publish the GitHub release.

## M15 — Polling, CPU and battery impact

- [x] Compare placement demand against M12 with synthetic data. Keep quota and temperature summaries current while folded, skip hidden details and stop closed-drawer memory reads.
- [x] Batch live Claude session files into one jq invocation per scan and replace per-file basename processes with shell expansion.
- [x] Skip Toolkit grouping in bars and drawers. Reuse grouped inventory until the source or filter changes.
- [x] Cover shared placement demand, folded Wi-Fi, Toolkit invalidation and real shell parsing of synthetic sessions.

### Audit results

Single placement, one-second ticks, connected Wi-Fi, battery present, default metrics, mocked commands. Counts are Herdr exec calls in the second simulated minute, excluding child processes launched within commands.

| Placement | M12 | M15 |
| --- | ---: | ---: |
| Sidebar, Codex + Claude + System folded | 108 | 16 |
| Sidebar, expanded | 108 | 108 |
| Closed drawer | 22 | 14 |
| Open drawer | 34 | 34 |
| Status bar | 22 | 22 |

The expanded sidebar's largest costs by launch count are memory (40 calls/minute) and connected Wi-Fi (36). The remaining 16 calls in the folded case keep temperature (12), quotas (2) and Toolkit counts (2) fresh. Multiple copies sharing a feed can reuse due readings.

With 500 synthetic skills, 20 warmups and 1,000 calls to Aleph.ui(), one Node CPU sample fell from 199 to 4 ms for the status bar and 166 to 2 ms for the sidebar. This isolates data preparation, excluding GPUI paint and external processes. Timing varies by machine. Reduced polling and CPU work are energy proxies. Actual battery drain and wakeups remain unmeasured.

## M12 — Personalization

- [x] Add Customize to the ⋯ menu. Use Herdr's shared preferences, preserve current defaults and offer Reset to defaults. Keep settings reachable even if all sections are hidden.
- [x] Let users show, hide and reorder Codex, Claude, Toolkit, Temperature, Memory, Battery and Wi-Fi in the sidebar and dialog.
- [x] Let users select status and tab bar metrics with a preview. Default to provider usage, CPU temperature and memory. Offer battery, live Wi-Fi traffic and active agents. Only poll optional metrics when needed. Speed tests remain manual.
- [x] Offer Compact, Balanced (current default) and Comfortable density.
- [x] Add privacy mode to hide Wi-Fi and Toolkit item names, including tooltips, while retaining counts and readings.
- [x] Test persistence, reset, privacy, narrow layouts and polling with synthetic fixtures. Run `pnpm test` and `pnpm check`. Verify populated views in Herdr because status alone can miss render errors.

Verified with 70 passing tests, `pnpm check` and separate Herdr checks of the menu, Customize, populated sidebar, dialog and bar using synthetic data. Herdr's hidden checker does not verify painted fit or live keyboard traversal.

### Suggested follow-ups

- M13 — Explore local usage history, daily consumption and temperature trends.
- M14 — Explore configurable quota, memory, temperature and connectivity alerts.

## M11 — Placement-specific layouts

- [x] Build pacing markers before attaching quota bars and enforce single-use elements in view tests.
- [x] Pair provider and resource cards in wide dialogs, with stacked fallbacks for narrow or detailed views.
- [x] Adapt status and tab bars to measured width, prioritizing quotas and adding miniature usage bars.
- [x] Show quota bars, system readings and available activity totals in the open drawer.
- [x] Exercise resize events, fallback layouts and drawer states with synthetic readings.
- [x] Refresh README screenshots in Herdr with synthetic readings.
- [ ] Verify live placement fit across window sizes.

## M10 — Smarter visualizations

- [x] Compare quota use with elapsed time for five-hour and seven-day windows.
- [x] Show app, wired and compressed memory alongside macOS pressure.
- [x] Show independent download and upload peaks from the last minute of observed Wi-Fi traffic.

## M9.1 — Sidebar polish

- [x] Shorten reset times and activity labels, distinguish idle and unknown sessions, and show Claude reading age on errors.
- [x] Highlight selected Toolkit categories and group items by provider.
- [x] Show machine health before Wi-Fi and emphasize live rates with a 60-second caption.

## M9 — Visual hierarchy and consistency

- [x] Emphasize quota values, strengthen tracks and wrap activity into compact rows.
- [x] Fold sidebar sections independently with summaries and shared state.
- [x] Label drawer readings, align provider order and refresh compact memory every 15 seconds.
- [x] Add keyboard activation, focus feedback and names for icon controls.
- [ ] Verify keyboard traversal and visual fit in live narrow placements.

## M8 — Wi-Fi monitoring

- [x] Show connection details and one minute of passive traffic in the dialog and sidebar.
- [x] Offer an interface-bound manual speed test and keep results in memory.
- [x] Cover traffic, network changes, hidden names and manual tests with synthetic fixtures.
- [x] Scale traffic graphs independently, show signal bars and idle latency, and explain hidden names and bandwidth use on hover.

## M7 — Unified Toolkit

- [x] Compare local skills, MCP entries, plugins and agents by provider and origin.
- [x] Open one category directly from its count and hide empty categories.
- [x] Add folding, filters, expandable lists and configured Codex defaults.
- [x] Test synthetic inventories, sensitive field exclusion and partial failures.

## M6 — Public release preparation

- [x] Remove portfolio scanning and project briefings.
- [x] Show Codex and Claude quotas and aggregate activity first.
- [x] Combine installed skills and keep Claude MCP details.
- [x] Put system readings last across placements.
- [x] Show the compact bar and expanded panel in the README with synthetic readings.
- [x] Document Codex and Claude data sources and refresh behavior with sequence diagrams.

## Owner checks

- [x] Confirm repository name, copyright attribution and artwork rights.
- [x] Review the release candidate and approve publication.
