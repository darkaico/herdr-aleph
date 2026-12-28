// How Aleph looks in each place. Plain functions of `ui` (see main.js), so they
// can be rendered and inspected in tests.

import { div, svg, PathBuilder, Background } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { SPOTS, MOD, SIZES } from "./placement.js";
import { visibleSections, systemGroup, DENSITIES, METRICS } from "./preferences.js";
import { activityText } from "./codex.js";
import { fmtTemp, tempLevel, readingAge, fmtGb } from "./system.js";

// Big Caslon ships with macOS: the closest to the design's Libre Caslon Text.
const SERIF = "Big Caslon";
// The design's wide letter-spacing, which gpui has no style for: thin spaces between the letters.
const tracked = (word) => [...word].join(" ");
const NAME = "ALEPH";

const mono = (el, ui) => (ui.mono ? el.font_family(ui.mono) : el);

// ---- the palette ----------------------------------------------------------
// Ink and slate, with an iridescent accent (from the Stitch design). A fixed look
// rather than the Herdr theme: Aleph is the same point wherever it sits.

export const HUD = {
  ink: "#0B0E16", // behind everything (surface-container-lowest)
  surface: "#10131C", // the panel itself
  card: "#181B24", // section cards (surface-container-low)
  cardHigh: "#1C1F28", // cards inside cards, buttons (surface-container)
  track: "#393F4D", // empty rings and bar cells (surface-container-high)
  hover: "#303847",
  outline: "#87929A", // labels, captions, the art
  text: "#E0E2EE",
  textSoft: "#BDC8D1",
  mint: "#6EE7B7",
  cyan: "#38BDF8", // normal readings (primary-container)
  violet: "#CEBDFF", // the week's limit (secondary)
  orbViolet: "#A78BFA",
  amber: "#F59E0B", // warm (tertiary-container)
  amberSoft: "#FFC174", // notes (tertiary)
  hot: "#FFB4AB", // hot (error)
};

const LEVEL_WORD = { ok: "NORMAL", warm: "WARM", hot: "HOT" };
const STATUS_WORD = { ok: "NOMINAL", warm: "WARM", hot: "HOT" };
const levelHue = (level, fine = HUD.cyan) => (level === "hot" ? HUD.hot : level === "warm" ? HUD.amber : fine);
const worst = (levels) => (levels.includes("hot") ? "hot" : levels.includes("warm") ? "warm" : "ok");

/** One size in the sidebar panel, another in the dialog. */
const z = (ui, small, big) => (ui.compact ? small : big);

// ---- small parts ----------------------------------------------------------

/** "SENSORS": the design's mono, uppercase caption. */
const label = (ui, text, color = HUD.outline, size = 11) => mono(div().flex_none().text_size(size).font_medium().text_color(color), ui).child(text.toUpperCase());

/** Mono reading text. */
const reading = (ui, text, color = HUD.text, size = 12) => mono(div().text_size(size).text_color(color), ui).child(text);

const note = (ui, text) => reading(ui, text, HUD.outline);

const spacing = (ui, small, big) => z(ui, small, big) + (ui.prefs.density === "Compact" ? -4 : ui.prefs.density === "Comfortable" ? 4 : 0);
const card = (ui) => v_flex().rounded(4).bg(HUD.card).p(spacing(ui, 8, 16));

/** A small mono tag on the raised card colour: a skill's name, or the base of a button. */
const tag = (ui, text, color = HUD.textSoft) => mono(div().flex_none().px(8).py(3).rounded(4).bg(HUD.cardHigh).text_size(11).text_color(color), ui).child(text);

function control(el, action, name) {
  const activate = cx => {
    cx.stop_propagation();
    action(cx);
  };
  return el.cursor_pointer().tab_index(0)
    .when(Boolean(name), e => e.accessibility_label(name))
    .hover(style => style.bg(HUD.hover))
    .focus(style => style.bg(HUD.track).text_color(HUD.cyan))
    .on_key_down((event, cx) => {
      if (!event.is_held && ["enter", "space"].includes(event.keystroke)) activate(cx);
    })
    .on_click((_event, cx) => activate(cx));
}

const chip = (id, text, color, onClick, ui) =>
  control(tag(ui, text, color).id(id).py(5), onClick,
    text === "⋯" ? "Show Aleph in…" : text === "✕" ? "Close Aleph" : text);

function heading(ui, title, summary, color = HUD.textSoft) {
  const key = "fold-" + title;
  const closed = ui.compact && ui.sectionState(key);
  const row = h_flex().items_center().justify_between().gap(6)
    .child(label(ui, (ui.compact ? closed ? "▸ " : "▾ " : "") + title, HUD.text, z(ui, 13, 12)));
  if (closed && summary) row.child(reading(ui, summary, color).min_w(0).truncate());
  if (!ui.compact) return row;
  return control(row.id(key).py(4).rounded(3), () => ui.act.section(key, !closed),
    (closed ? "Expand " : "Collapse ") + title);
}

/** A row of separate cells filled to `share`; a cell that's partly filled shows dimmer. */
function cells(n, share, color, { height, gap }) {
  const filled = (Math.max(0, Math.min(100, share)) / 100) * n;
  return h_flex()
    .w_full()
    .h(height)
    .gap(gap)
    .children(
      Array.from({ length: n }, (_, i) => {
        const bg = i + 1 <= filled ? color : i < filled && filled - i >= 0.25 ? `${color}B3` : HUD.track;
        return div().flex_1().h_full().rounded(1).bg(bg);
      }),
    );
}

// ---- the Aleph point ------------------------------------------------------

const CIRCLE = () =>
  PathBuilder.fill().move_to("50%", "0%").arc_to("50%", "50%", 0, false, true, "50%", "100%").arc_to("50%", "50%", 0, false, true, "50%", "0%").close().build();

/** One painted circle filling its parent, in a two-stop gradient running to the bottom right. */
const disc = (from, to) => globalThis.window.paint_path(CIRCLE(), Background.linear_gradient(135, from, to).color_space("oklab")).absolute().top(0).left(0).size_full();

/**
 * The iridescent sphere: cyan into violet, with amber coming up from below,
 * two gradient discs over each other. `orbit` adds the dashed ring around it.
 */
function orb(size, { orbit = false } = {}) {
  const painted = typeof globalThis.window?.paint_path === "function";
  const sphere = div()
    .relative()
    .size(size)
    .flex_none()
    .when(painted, (el) =>
      el
        .child(disc(Background.stop(HUD.cyan, 0.1), Background.stop(HUD.orbViolet, 0.6)))
        .child(disc(Background.stop(`${HUD.orbViolet}00`, 0.5), Background.stop(HUD.amber, 1))),
    )
    .when(!painted, (el) => el.rounded(size / 2).bg(HUD.orbViolet));
  if (!orbit) return sphere;
  const ring = Math.round(size * 1.25);
  const inset = (ring - size) / 2;
  return div()
    .relative()
    .size(ring)
    .flex_none()
    .child(svg(`mods/${MOD}/art/orbit.svg`).absolute().top(0).left(0).size(ring).text_color(HUD.outline).loop("opacity", { from: 0.35, to: 1, period: 2400 }))
    .child(div().absolute().top(inset).left(inset).child(sphere));
}

// ---- sections, shared by the dialog and the sidebar panel ---------------

/** A ring filled to the reading, nearest 5%, with the temperature inside. */
function ring(ui, c, color) {
  const size = z(ui, 48, 80);
  const step = Math.round(c.share / 5) * 5;
  return div()
    .relative()
    .size(size)
    .flex_none()
    .child(svg(`mods/${MOD}/arcs/track.svg`).absolute().top(0).left(0).size(size).text_color(HUD.track))
    .child(svg(`mods/${MOD}/arcs/arc-${step}.svg`).absolute().top(0).left(0).size(size).text_color(color))
    .child(
      h_flex()
        .absolute()
        .top(0)
        .left(0)
        .size(size)
        .items_center()
        .justify_center()
        .child(reading(ui, c.value, c.level === "ok" ? HUD.text : color, z(ui, 12, 18))),
    );
}

const legend = (ui) =>
  h_flex()
    .gap(12)
    .children(
      ["ok", "warm", "hot"].map((level) =>
        h_flex()
          .gap(4)
          .items_center()
          .child(div().size(6).rounded(3).bg(levelHue(level)))
          .child(label(ui, LEVEL_WORD[level], levelHue(level))),
      ),
    );

/** Temperature: a ring per sensor, side by side, coloured by how hot it runs. */
export function sensors(ui) {
  const gauges = ui.sensors.map((c) => {
    const g = v_flex()
      .flex_1()
      .min_w(0)
      .items_center()
      .gap(z(ui, 4, 8))
      .child(ring(ui, c, levelHue(c.level)))
      .child(label(ui, c.label, ui.compact ? HUD.outline : HUD.textSoft));
    return ui.compact ? g : g.p(12).rounded(4).bg(HUD.cardHigh);
  });
  return card(ui)
    .gap(z(ui, 8, 12))
    .child(
      h_flex()
        .justify_between()
        .items_center()
        .child(label(ui, "Temperature"))
        .when(!ui.compact && gauges.length > 0, (el) => el.child(legend(ui))),
    )
    .child(gauges.length ? h_flex().gap(z(ui, 4, 12)).children(gauges) : note(ui, ui.sensorsNote ?? "Reading…"));
}

const gbNumber = (value) => value.replace(/ GB$/, "");

/** Physical memory by category, with the remaining track showing available memory. */
export function memory(ui) {
  const m = ui.memory;
  if (!m) return card(ui).gap(8).child(label(ui, "Memory")).child(note(ui, ui.memoryNote ?? "Reading…"));
  const [used, free] = ui.memoryParts;
  const total = `${Math.round(m.total / 1024 ** 3)} GB`;
  const summary = ui.compact || ui.paired ? `${gbNumber(used.value)} / ${total}` : `${used.value} used · ${free.value} free`;
  const parts = [
    ["Apps", m.app, HUD.cyan],
    ["Wired", m.wired, HUD.violet],
    ["Compressed", m.compressed, HUD.mint],
  ];
  const pressure = { ok: "Normal", warm: "Warning", hot: "Critical" }[m.level] ?? "Unavailable";
  const scale = Math.max(m.total, m.app + m.wired + m.compressed);
  return card(ui).gap(z(ui, 6, 8))
    .child(h_flex().justify_between().items_center().gap(8).child(label(ui, "Memory")).child(reading(ui, summary)))
    .child(h_flex().w_full().h(z(ui, 7, 10)).rounded(2).overflow_hidden().bg(HUD.track)
      .children(parts.map(([, bytes, color]) => div().h_full().w((100 * bytes / scale) + "%").bg(color))))
    .child(h_flex().flex_wrap().justify_between().gap(6).children(parts.map(([name, bytes, color]) =>
      v_flex().child(reading(ui, name, color, 11)).child(reading(ui, fmtGb(bytes), HUD.textSoft)))))
    .child(h_flex().justify_between().child(note(ui, "Pressure")).child(reading(ui, pressure, levelHue(m.level, HUD.textSoft))));
}

function wifi(ui) {
  const { info, history, running, failed, result } = ui.wifi;
  const header = h_flex().items_center().justify_between();
  const box = card(ui).gap(6);
  const title = heading(ui, "Wi-Fi", info?.state || "Unavailable");
  if (ui.compact && ui.sectionState("fold-Wi-Fi")) return box.child(title);
  header.child(title.flex_1());
  if (!info?.device) return box.child(header).child(note(ui, info?.state ?? "Wi-Fi unavailable"));
  header.gap(8).child(note(ui, "60s"));
  const { signal, link, band } = info;
  const strength = signal >= -55 ? 4 : signal >= -67 ? 3 : signal >= -75 ? 2 : 1;
  const quality = ["", "Weak", "Fair", "Good", "Excellent"][strength];
  if (signal < 0) {
    header.child(h_flex().items_end().gap(2).children([1, 2, 3, 4].map(i =>
      div().w(3).h(i * 3).bg(i <= strength ? HUD.cyan : HUD.track))));
  }
  const details = [band, signal < 0 && `${quality} · ${signal} dBm`, link > 0 && `Link ${Math.round(link)} Mbps`];
  const name = ui.prefs.privacy ? null : info.ssid?.replace(/[\x00-\x1f]/g, " ");
  box.child(header).child(reading(ui, name || "Connected").min_w(0).truncate()
    .id("aleph-wifi-name").tooltip(ui.prefs.privacy ? "Network name hidden" : name || "macOS withheld the network name. Check Wi-Fi in Control Center."))
    .child(note(ui, details.filter(Boolean).join(" · ")));
  const rate = n => n == null ? "–" : n > 0 && n < 0.1 ? "<0.1" : n.toFixed(1);
  const traffic = (key, title, color) => {
    const peak = Math.max(0, ...history.map(p => p[key]));
    const graph = h_flex().w_full().h(16).items_end().gap(1)
      .children(Array.from({ length: 30 }, (_, i) => {
        const value = history[i + history.length - 30]?.[key];
        const height = value ? Math.max(2, Math.round(16 * value / peak)) : 1;
        return div().flex_1().h(height).bg(value == null ? HUD.track : color);
      }));
    return v_flex().flex_1().min_w(0)
      .child(label(ui, title, color))
      .child(reading(ui, rate(history.at(-1)?.[key]) + " Mbps", HUD.text, z(ui, 14, 16)).font_medium())
      .child(graph)
      .child(reading(ui, "Peak " + rate(history.length ? peak : null) + " Mbps", HUD.outline, 11));
  };
  box.child(h_flex().gap(8).child(traffic("down", "↓ Download", HUD.cyan)).child(traffic("up", "↑ Upload", HUD.violet)));
  if (result) {
    const age = readingAge(result.time, Date.now());
    const latency = result.latency == null ? "" : ` · ${result.latency} ms idle`;
    box.child(note(ui, "Last speed test · " + age + latency))
      .child(reading(ui, `↓ ${rate(result.down)} Mbps   ↑ ${rate(result.up)} Mbps`));
  }
  if (failed) box.child(reading(ui, "Speed test failed", HUD.amberSoft));
  if (running) return box.child(note(ui, "Testing speed…"));
  const warning = "Uses bandwidth for up to 30 seconds.";
  return box.child(h_flex().child(chip("aleph-speed", "Run speed test", HUD.textSoft, ui.act.speed, ui)
    .tooltip(warning).accessibility_label("Run speed test. " + warning)));
}

/** Battery: how much charge is left, and how long it lasts or takes to fill. */
export function battery(ui) {
  const b = ui.battery;
  const summary = ui.compact || ui.paired ? b.value : `${b.value} · ${b.detail}`;
  const color = b.charging ? HUD.cyan : levelHue(b.level, HUD.cyan);
  return card(ui)
    .gap(z(ui, 4, 8))
    .child(h_flex().justify_between().items_center().gap(8).child(label(ui, "Battery")).child(reading(ui, summary, b.level === "ok" ? HUD.text : color)))
    .child(cells(z(ui, 10, 16), b.share, color, ui.compact ? { height: 6, gap: 2 } : { height: 10, gap: 4 }))
    .when((ui.compact || ui.paired) && Boolean(b.detail), (el) => el.child(note(ui, b.detail)));
}

const PENDING_LIMITS = [
  { id: "session", label: "Session", value: "–", level: "ok", share: 0, reset: "" },
  { id: "week", label: "Week", value: "–", level: "ok", share: 0, reset: "" },
];

const limitHue = (r) => levelHue(r.level, r.id === "session" ? HUD.cyan : HUD.violet);

/** Claude: the plan limits /usage shows, with when they reset. */
export function usage(ui) {
  return limitCard(ui, "Claude", ui.usage.length ? ui.usage : PENDING_LIMITS,
    ui.usageNote ?? (ui.usage.length ? "USED" : "Reading…"), true);
}

function sessionText(s) {
  if (!s) return "activity unavailable";
  if (!s.total) return "no sessions";
  const other = s.total - s.busy - s.idle;
  return [s.busy && s.busy + " busy", s.idle && s.idle + " idle", other && other + " unknown"].filter(Boolean).join(" · ");
}

function limitCard(ui, provider, shown, right, claude = false) {
  const rightColor = claude && ui.usageNote ? HUD.amberSoft : HUD.outline;
  const session = shown.find(r => r.id === "session");
  const warning = claude && ui.usageNote;
  if (warning && ui.compact) right = warning.includes("rate limiting") ? "Rate limited" : "Read failed";
  if (warning && ui.usageAge) right += " · " + ui.usageAge;
  const title = heading(ui, provider, warning ? right : session?.value || "–", warning ? HUD.amberSoft : session && limitHue(session));
  if (ui.compact && ui.sectionState("fold-" + provider)) return card(ui).child(title);
  const head = h_flex()
    .justify_between()
    .items_center()
    .gap(8)
    .child(title.flex_1())
    .child(mono(div().min_w(0).truncate().text_size(z(ui, 11, 12)).text_color(rightColor), ui)
      .when(Boolean(warning), el => el.id("claude-warning").tooltip(ui.usageNote).accessibility_label(ui.usageNote))
      .child(right));
  const rows = shown.map((r) => {
    const line = h_flex()
      .justify_between()
      .items_center()
      .gap(8)
      .child(div().flex_none().text_size(12).text_color(HUD.text).child(r.label))
      .child(
        h_flex()
          .min_w(0)
          .gap(8)
          .items_center()
          .when(Boolean(r.reset) && !ui.columns, (el) => el.child(mono(div().min_w(0).truncate().text_size(12).text_color(HUD.outline), ui)
            .id(provider + "-reset-" + r.id).tooltip(r.reset).child(ui.compact ? r.reset.replace(/^resets (in )?/, "") : r.reset)))
          .child(reading(ui, r.value, limitHue(r), ui.columns && r.id === "session" ? 20 : z(ui, 14, 16)).font_medium().flex_none()),
      );
    const height = z(ui, 6, 8);
    const bar = div().relative().w_full().h(height).rounded(1).bg(HUD.track)
      .child(div().h_full().w(r.share + "%").bg(limitHue(r)));
    const paced = r.elapsed != null && !warning;
    if (paced) {
      const hint = `${r.elapsed}% of window elapsed · ${r.value} used`;
      bar.id(provider + "-pace-" + r.id).tooltip(hint).accessibility_label(hint)
        .child(div().absolute().left(r.elapsed + "%").top(-2).w(3).h(height + 4).bg(HUD.text)
          .border_l_1().border_color(HUD.ink));
    }
    const row = v_flex().gap(4).child(line).child(bar);
    if (ui.columns && r.reset) row.child(note(ui, r.reset));
    const above = paced && Math.round(r.share) > r.elapsed;
    return row.when(above, el => el.child(reading(ui, "Above pace · " + r.elapsed + "% elapsed", HUD.amberSoft, 11)));
  });
  const activity = claude ? sessionText(ui.sessions) : activityText(ui.activity);
  return card(ui).gap(z(ui, 4, 12)).child(head).children(rows)
    .when(!claude && !ui.prefs.privacy && !ui.prefs.hidden.includes("Toolkit") && Boolean(ui.toolkit?.defaults), el => el.child(note(ui, "Defaults · " + ui.toolkit.defaults)))
    .child(h_flex().flex_wrap().gap(6).children(activity.split(" · ").map(line =>
      reading(ui, line, /running|busy/.test(line) ? HUD.mint : /approval|input|failed/.test(line) ? HUD.amberSoft : HUD.outline))));
}

/** The thin rule between the limits and the toolkit, with the ℵ in it. */
const alephRule = (ui) =>
  h_flex()
    .items_center()
    .gap(8)
    .child(div().w(z(ui, 8, 16)).h(1).bg(HUD.track))
    .child(reading(ui, "ℵ", HUD.outline, 11))
    .child(div().flex_1().h(1).bg(HUD.track));

export function toolkit(ui) {
  const t = ui.toolkit;
  const count = t?.sections.reduce((sum, section) => sum + section.total, 0);
  const panel = card(ui).child(heading(ui, "Toolkit", t ? count + " tools" : "Reading…")).gap(z(ui, 6, 8));
  if (ui.compact && ui.sectionState("fold-Toolkit")) return panel;
  if (!ui.compact) panel.child(alephRule(ui));
  if (!t) return panel.child(note(ui, "Reading…"));
  const button = (el, id, action) => control(el.id("aleph-" + id).py(4), action);
  const wrap = () => h_flex().flex_wrap().gap(4);
  const categories = t.sections.filter(section => section.total);
  const active = categories.find(section => section.key === ui.category);
  const row = wrap();
  for (const section of categories) {
    const { key, total } = section;
    const selected = section === active;
    const title = (selected ? "▾ " : "▸ ") + key.toUpperCase() + " " + total;
    const tab = tag(ui, title, selected ? HUD.cyan : HUD.textSoft)
      .when(ui.compact, el => el.px(5).bg(HUD.card).border_b_1().border_color(selected ? HUD.cyan : HUD.card));
    row.child(button(tab, key, () => ui.act.category(key)));
  }
  if (categories.length) panel.child(row);
  else if (!t.warnings.length) panel.child(note(ui, "No tools found"));
  panel.children(t.warnings.map(w => note(ui, w)));
  if (!active) return panel;

  const filters = ["All", "Codex", "Claude", "Both"].map(value =>
    button(tag(ui, value, t.filter === value ? HUD.cyan : HUD.textSoft), "filter-" + value, () => ui.act.filter(value)));
  panel.child(wrap().children(filters));
  const { key, items, limit } = active;
  if (!items.length) return panel.child(note(ui, "No matches for this filter"));
  if (ui.prefs.privacy) {
    for (const provider of ["Both", "Claude", "Codex"]) {
      const total = items.filter(item => item.provider === provider).length;
      if (total) panel.child(reading(ui, provider + " · " + total));
    }
    return panel;
  }
  const more = key + "-more";
  const expanded = ui.sectionState(more);
  const visible = expanded ? items : items.slice(0, limit);
  for (const provider of ["Both", "Claude", "Codex"]) {
    const group = visible.filter(item => item.provider === provider);
    if (!group.length) continue;
    if (ui.compact) panel.child(label(ui, provider));
    panel.child(wrap().when(!ui.compact, el => el.child(note(ui, provider))).children(group.map((item, i) =>
      mono(div().min_w(0).truncate().px(6).py(2).rounded(4).bg(HUD.cardHigh).text_size(11)
        .text_color(item.disabled ? HUD.outline : HUD.textSoft), ui)
        .id(`aleph-${key}-${provider}-${i}`).tooltip(item.tip)
        .when(item.disabled, el => el.accessibility_label(item.name + " disabled")).child((item.disabled ? "○ " : "") + item.name))));
  }
  if (items.length > limit) {
    const title = expanded ? "Show less" : "+" + (items.length - limit) + " more";
    panel.child(h_flex().child(button(tag(ui, title, HUD.cyan), more, () => ui.act.section(more, !expanded))));
  }
  return panel;
}

const usageTooltip = (ui) => ui.usage.map((r) => `Claude ${r.label.toLowerCase()} ${r.value}${r.reset ? ` · ${r.reset}` : ""}`);

/** How the machine is doing overall: the worst of the sensors and memory. */
const overall = (ui) => worst([...ui.sensors.map((c) => c.level), ui.memory?.level ?? "ok"]);

// ---- the looks ----------------------------------------------------------

/** The four labyrinth corner marks, inset from the frame's edges. */
const corners = () => {
  const mark = (pos) => pos(div().absolute().size(12).border_color(`${HUD.outline}66`));
  return [
    mark((el) => el.top(12).left(12).border_t_1().border_l_1()),
    mark((el) => el.top(12).right(12).border_t_1().border_r_1()),
    mark((el) => el.bottom(12).left(12).border_b_1().border_l_1()),
    mark((el) => el.bottom(12).right(12).border_b_1().border_r_1()),
  ];
};

/** The faint Library-of-Babel circles and hexagons behind the dialog. */
const babel = () => svg(`mods/${MOD}/art/babel.svg`).absolute().top(0).left(-20).size(600).text_color(`${HUD.outline}2E`);

const wordmark = (ui, size) => div().flex_none().font_family(SERIF).text_size(size).text_color(HUD.text).child(tracked(NAME));

/** The HUD's header: the sphere, ALEPH, the greeting and (in the dialog) its line, then the buttons. */
function hudHeader(ui, { greetingId, buttons }) {
  const { act } = ui;
  const greet = div()
    .id(greetingId)
    .min_w(0)
    .truncate()
    .text_size(12)
    .text_color(HUD.textSoft)
    .when(ui.compact, (el) => control(el, act.open, "Open Aleph"))
    .child(ui.greeting);
  const title = h_flex().gap(z(ui, 8, 10)).items_baseline().min_w(0).child(wordmark(ui, z(ui, 14, 20))).child(greet);
  return h_flex()
    .flex_none()
    .justify_between()
    .items_center()
    .gap(12)
    .child(
      h_flex()
        .gap(z(ui, 8, 12))
        .items_center()
        .min_w(0)
        .child(ui.compact ? orb(18) : orb(26, { orbit: true }))
        .child(
          ui.compact
            ? title
            : v_flex()
                .min_w(0)
                .gap(2)
                .child(title)
                .child(mono(div().truncate().text_size(12).text_color(HUD.outline), ui).child(`ℵ // EL PUNTO DE TODOS LOS PUNTOS · ${ui.time}`)),
        ),
    )
    .child(h_flex().flex_none().gap(8).children(buttons));
}

function pair(id, left, right) {
  return h_flex().id(id).w_full().gap(12)
    .child(left.flex_1().min_w(0)).child(right.flex_1().min_w(0));
}

/** The frame both the dialog and the panel use: the surface, its corner marks, the three sections. */
function hud(ui, id, header) {
  const render = {
    Codex: () => limitCard(ui, "Codex", ui.codex.rows, ui.codex.note),
    Claude: usage, Toolkit: toolkit, Temperature: sensors, Memory: memory,
    Battery: ui.battery && battery, "Wi-Fi": ui.wifi && wifi,
  };
  const keys = visibleSections(ui.prefs).filter(key => render[key]);
  const grouped = systemGroup(keys);
  const cards = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (grouped.includes(key)) {
      if (key === grouped[0]) cards.push(heading(ui, "System", grouped.includes("Temperature") ? fmtTemp(ui.headline) : ""));
      if (ui.compact && ui.sectionState("fold-System")) continue;
    }
    const next = keys[i + 1];
    const providers = ui.columns && ["Codex", "Claude"].includes(key) && ["Codex", "Claude"].includes(next);
    const resources = ui.wide && ["Memory", "Battery"].includes(key) && ["Memory", "Battery"].includes(next);
    const context = resources ? { ...ui, paired: true } : ui;
    const first = render[key](context);
    if (providers || resources) {
      cards.push(pair(providers ? "aleph-providers" : "aleph-resources", first, render[next](context)));
      i++;
    } else cards.push(first);
  }
  if (!cards.length) cards.push(note(ui, "No sections visible. Choose Customize from the menu."));
  return div()
    .id(id)
    .relative()
    .size_full()
    .bg(HUD.surface)
    .rounded(z(ui, 0, 8))
    .overflow_hidden()
    .when(!ui.compact, (el) => el.child(babel()))
    .child(
      v_flex()
        .size_full()
        .p(z(ui, 16, 24))
        .gap(spacing(ui, 12, 16))
        .child(header)
        .child(
          v_flex()
            .id(`${id}-body`)
            .flex_1()
            .min_h(0)
            .overflow_y_scroll()
            .gap(spacing(ui, 12, 16))
            .children(cards)
        ),
    )
    .when(!ui.compact, (el) => el.children(corners()));
}

/** The dialog: the HUD, full size, with Show in… and close. */
export function dialog(ui) {
  const { act } = ui;
  const wide = (ui.width ?? 560) >= 540;
  const columns = wide && !ui.usageNote && ui.usage.length <= 2 && ui.codex.rows.length > 0
    && ui.codex.note.length <= 18 && (ui.toolkit?.defaults?.length ?? 0) <= 32;
  ui = { ...ui, columns, wide };
  return hud(
    ui,
    "aleph-dialog",
    hudHeader(ui, {
      greetingId: "aleph-dialog-greeting",
      buttons: [chip("aleph-show-in", "Show in…", HUD.cyan, act.menu, ui), chip("aleph-close", "✕", HUD.textSoft, act.close, ui)],
    }),
  );
}

/** In a sidebar: the compact HUD; click the greeting for the dialog. */
export function panel(ui) {
  const { act } = ui;
  const small = { ...ui, compact: true };
  return hud(small, "aleph-panel", hudHeader(small, { greetingId: "aleph-panel-greeting", buttons: [chip("aleph-more", "⋯", HUD.textSoft, act.menu, small)] }));
}

/** The strip's readings: hottest temperature, memory used, the session's limit, each with its level. */
function quickReadings(ui) {
  const out = [];
  const s = ui.usage.find((r) => r.id === "session");
  const c = ui.codex.rows.find(r => r.id === "session");
  if (c) out.push({ key: "CODEX", value: c.value, level: c.level, share: c.share });
  if (s) out.push({ key: "CLAUDE", value: s.value, level: s.level, share: s.share });
  const cpu = ui.sensors.find((c) => c.id === "cpu");
  if (cpu) out.push({ key: "CPU", value: cpu.value, level: cpu.level });
  else if (ui.headline != null) out.push({ key: "TEMP", value: fmtTemp(ui.headline), level: tempLevel(ui.headline) });
  if (ui.memory) out.push({ key: "MEM", value: `${Math.round(ui.memoryParts[0].share)}%`, level: ui.memory.level });
  return out;
}

/** In the status bar or tab bar: the sphere, ALEPH and a few readings, on its own dark pill. */
export function strip(ui) {
  const { t, act } = ui;
  const width = ui.width ?? SIZES[ui.spot] ?? SIZES.status;
  const wide = width >= 440;
  const short = width < 330;
  const selected = key => ui.prefs.bar.includes(key);
  const keys = { CODEX: "Codex", CLAUDE: "Claude", CPU: "Temperature", TEMP: "Temperature", MEM: "Memory" };
  const items = quickReadings(ui).filter(r => selected(keys[r.key]));
  const tips = [];
  if (selected("Codex")) tips.push(...ui.codex.rows.map(r => `Codex ${r.label} ${r.value} used · ${r.reset} · ${ui.codex.note}`));
  if (selected("Claude")) tips.push(...usageTooltip(ui));
  if (selected("Temperature")) tips.push(...ui.sensors.map(c => c.label + " " + c.value));
  if (selected("Memory") && ui.memory) tips.push("Memory " + Math.round(ui.memoryParts[0].share) + "%");
  if (selected("Battery") && ui.battery) {
    items.push({ key: "BAT", value: ui.battery.value, level: ui.battery.level });
    tips.push("Battery " + ui.battery.value + " · " + ui.battery.detail);
  }
  const traffic = ui.wifi?.history.at(-1);
  if (selected("Wi-Fi") && traffic) {
    items.push({ key: "Wi-Fi", value: `↓${traffic.down.toFixed(1)} ↑${traffic.up.toFixed(1)}` });
    tips.push(`Wi-Fi ↓${traffic.down.toFixed(1)} ↑${traffic.up.toFixed(1)} Mbps`);
  }
  if (selected("Active agents") && ui.activity && ui.sessions) {
    const active = ui.activity.running + ui.sessions.busy;
    items.push({ key: "ACT", value: String(active) });
    tips.push(active + " active agents");
  }
  const visible = [];
  // shortcut: estimate mono widths until Herdr exposes measured text sizes.
  let remaining = width - (wide ? 110 : short ? 48 : 64);
  for (const item of items) {
    const cost = item.key === "Wi-Fi" ? 8 * (item.value.length + 6) : short ? 58 : 69;
    if (width < 175 || (width < 285 && visible.length === 2)) break;
    if (remaining < cost) continue;
    visible.push(item);
    remaining -= cost;
  }
  const names = { CODEX: "CX", CLAUDE: "CL", MEM: "RAM" };
  return h_flex()
    .id("aleph-strip")
    .size_full().overflow_hidden()
    .items_center()
    .justify_end()
    .px(short ? 2 : 6)
    .when(ui.spot === "status", (el) => el.bg(t.chrome).border_t_1().border_color(t.border))
    .child(
      control(h_flex().id("aleph-strip-open"), act.open, "Open Aleph")
        .h(22)
        .px(short ? 4 : 6)
        .gap(short ? 4 : 6)
        .items_center()
        .rounded(4)
        .bg(HUD.surface)
        .tooltip([...tips, ui.time].join("\n"))
        .child(h_flex().gap(6).items_center().child(orb(12)).when(wide, el => el.child(label(ui, NAME, HUD.text))))
        .children(
          visible.map(r => {
            const color = levelHue(r.level, HUD.cyan);
            const metric = h_flex().gap(3).items_center()
              .child(reading(ui, short ? names[r.key] || r.key : r.key, HUD.textSoft, 11))
              .child(reading(ui, r.value, levelHue(r.level, HUD.text), 12).font_medium());
            if (r.share == null) return metric;
            return v_flex().gap(1).child(metric)
              .child(div().h(2).w_full().bg(HUD.track).child(div().h_full().w(r.share + "%").bg(color)));
          }),
        )
        .when(width >= 75, el => el.child(
          control(reading(ui, "⋯", HUD.textSoft).id("aleph-more").px(4).py(3), act.menu, "Show Aleph in…"),
        )),
    );
}

/** Floating on the window's edge: the sphere and a reading peek out; hover for the card. */
export function drawer(ui) {
  const { act } = ui;
  const open = Boolean(ui.placement?.hovered);
  const items = quickReadings(ui);
  const frame = v_flex().id("aleph-drawer").size_full().rounded(8).bg(HUD.surface).border_1().border_color(HUD.track);
  if (!open) {
    return frame
      .p(6)
      .gap(5)
      .items_center()
      .child(orb(18))
      .children(items.filter((r) => r.key !== "MEM").map(r =>
        v_flex().items_center().child(label(ui, r.key, HUD.textSoft, 10)).child(reading(ui, r.value, levelHue(r.level, HUD.text), 12))));
  }
  const status = overall(ui);
  const providers = items.filter(r => r.share != null);
  const system = items.filter(r => r.share == null);
  const active = ui.activity && ui.sessions ? ui.activity.running + ui.sessions.busy : null;
  return frame
    .p(10).gap(8).overflow_y_scroll()
    .child(h_flex().justify_between().items_center()
      .child(h_flex().gap(8).items_center().child(orb(16)).child(wordmark(ui, 14)))
      .child(reading(ui, system.length ? STATUS_WORD[status] : "–", levelHue(status))))
    .children(providers.map(r => v_flex().gap(4)
      .child(h_flex().justify_between().child(label(ui, r.key, HUD.textSoft)).child(reading(ui, r.value, levelHue(r.level))))
      .child(cells(10, r.share, levelHue(r.level), { height: 5, gap: 2 }))))
    .when(system.length > 0, el => el.child(h_flex().justify_between().flex_wrap().gap(6)
      .children(system.map(r => h_flex().gap(4).items_center()
        .child(label(ui, r.key)).child(reading(ui, r.value, levelHue(r.level, HUD.text)))))))
    .child(h_flex().justify_end().items_center().gap(6)
      .when(active != null, el => el.child(reading(ui, active + " active", active ? HUD.mint : HUD.outline).flex_1()))
      .child(chip("aleph-open", "Open", HUD.cyan, act.open, ui))
      .child(chip("aleph-more", "⋯", HUD.textSoft, act.menu, ui)));
}

/** The "Show in…" popup: a switch per place. */
export function menu(ui) {
  const { t, act } = ui;
  const rows = SPOTS.map((s) => {
    const state = ui.spots[s.id];
    return h_flex()
      .id(`aleph-spot-${s.id}`)
      .h(28)
      .px(10)
      .gap(8)
      .items_center()
      .rounded(5)
      .when(state.enabled, (el) => control(el, () => act.place(s.id), s.label))
      .when(!state.enabled, (el) => el.opacity(0.45).tooltip("This layout has no place for it"))
      .child(div().w(14).text_size(12).text_color(t.accent).child(state.on ? "✓" : ""))
      .child(div().flex_1().text_size(12.5).text_color(t.foreground).child(s.label));
  });
  return v_flex()
    .size_full()
    .p(6)
    .gap(2)
    .bg(t.popover)
    .child(control(div().id("aleph-customize").px(10).py(6).rounded(5).text_size(13).text_color(t.foreground)
      .child("Customize…"), act.customize, "Customize Aleph"))
    .child(div().px(10).py(6).text_size(11).text_color(t.dim).child("Show Aleph in"))
    .children(rows)
    .when(Boolean(ui.note), (el) => el.child(div().px(10).pt(6).text_size(11).text_color(t.dim).child(ui.note)));
}

/** The menu's size for its rows, so the popup fits it. */
export const MENU_SIZE = { width: 240, height: 6 * 2 + 56 + SPOTS.length * 30 + 44 };

export function customize(ui) {
  const { prefs, save } = ui;
  const toggle = (list, key) => list.includes(key) ? list.filter(k => k !== key) : [...list, key];
  const option = (id, name, on, action) =>
    chip(id, (on ? "✓ " : "○ ") + name, on ? HUD.cyan : HUD.textSoft, action, ui);
  const wrap = () => h_flex().flex_wrap().gap(6);
  const body = v_flex().id("aleph-options").flex_1().min_h(0).overflow_y_scroll().gap(8)
    .child(label(ui, "Sidebar & dialog"));
  prefs.order.forEach((key, index) => {
    const row = h_flex().gap(6).items_center()
      .child(option("show-" + key, key, !prefs.hidden.includes(key), () => save({ hidden: toggle(prefs.hidden, key) })))
      .child(div().flex_1());
    for (const step of [-1, 1]) {
      const target = index + step;
      const direction = step < 0 ? "up" : "down";
      const move = tag(ui, step < 0 ? "↑" : "↓").py(5).px(12).id(direction + "-" + key);
      if (!prefs.order[target]) row.child(move.opacity(0.35));
      else row.child(control(move, () => {
        const order = [...prefs.order];
        [order[index], order[target]] = [order[target], order[index]];
        save({ order });
      }, "Move " + key + " " + direction));
    }
    body.child(row);
  });
  const samples = {
    Codex: "CX 32%", Claude: "CL 45%", Temperature: "CPU 42°C", Memory: "RAM 56%",
    Battery: "BAT 80%", "Wi-Fi": "Wi-Fi ↓4.2 ↑0.3", "Active agents": "ACT 2",
  };
  body.child(label(ui, "Status & tab bars"))
    .child(wrap().children(METRICS.map(key => option("bar-" + key, key, prefs.bar.includes(key),
      () => save({ bar: toggle(prefs.bar, key) })))))
    .child(label(ui, "Preview · sample values"))
    .child(wrap().id("bar-preview").p(8).rounded(4).bg(HUD.card).child(orb(12))
      .children(prefs.bar.map(key => reading(ui, samples[key]))))
    .child(label(ui, "Panel density"))
    .child(wrap().children(DENSITIES.map(density => option("density-" + density, density,
      prefs.density === density, () => save({ density })))))
    .child(wrap().child(option("privacy", "Privacy mode", prefs.privacy, () => save({ privacy: !prefs.privacy }))))
    .child(note(ui, "Hide network and Toolkit names, including tooltips."));
  return v_flex().size_full().p(16).gap(12).rounded(8).bg(HUD.surface)
    .child(h_flex().items_center().justify_between().child(label(ui, "Customize Aleph", HUD.text, 14))
      .child(chip("aleph-close", "✕", HUD.textSoft, ui.act.close, ui)))
    .child(body)
    .child(h_flex().justify_between()
      .child(chip("reset", "Reset to defaults", HUD.textSoft, () => save(null), ui))
      .child(chip("done", "Done", HUD.cyan, ui.act.close, ui)));
}
