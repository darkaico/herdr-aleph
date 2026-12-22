// How Aleph looks in each place. Plain functions of `ui` (see main.js), so they
// can be rendered and inspected in tests.

import { div, svg, PathBuilder, Background } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { SPOTS, MOD } from "./placement.js";
import { activityText } from "./codex.js";
import { fmtTemp, tempLevel } from "./system.js";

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
  track: "#272A33", // empty rings and bar cells (surface-container-high)
  hover: "#272A33",
  outline: "#87929A", // labels, captions, the art
  text: "#E0E2EE",
  textSoft: "#BDC8D1",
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

const card = (ui) => v_flex().rounded(4).bg(HUD.card).p(z(ui, 8, 16));

/** A small mono tag on the raised card colour: a skill's name, or the base of a button. */
const tag = (ui, text, color = HUD.textSoft) => mono(div().flex_none().px(8).py(3).rounded(4).bg(HUD.cardHigh).text_size(11).text_color(color), ui).child(text);

const chip = (id, text, color, onClick, ui) =>
  tag(ui, text, color)
    .id(id)
    .cursor_pointer()
    .hover((s) => s.bg(HUD.hover).text_color(HUD.text))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onClick();
    });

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

/** Memory: what's used of the total, as one row of cells. */
export function memory(ui) {
  const m = ui.memory;
  if (!m) return card(ui).gap(8).child(label(ui, "Memory")).child(note(ui, ui.memoryNote ?? "Reading…"));
  const [used, free] = ui.memoryParts;
  const total = `${Math.round(m.total / 1024 ** 3)} GB`;
  const summary = ui.compact ? `${gbNumber(used.value)} / ${total}` : `${used.value} used · ${free.value} free`;
  return card(ui)
    .gap(z(ui, 4, 8))
    .child(h_flex().justify_between().items_center().gap(8).child(label(ui, "Memory")).child(reading(ui, summary)))
    .child(cells(z(ui, 10, 16), used.share, levelHue(m.level), ui.compact ? { height: 6, gap: 2 } : { height: 10, gap: 4 }));
}

/** Battery: how much charge is left, and how long it lasts or takes to fill. */
export function battery(ui) {
  const b = ui.battery;
  const summary = ui.compact ? b.value : `${b.value} · ${b.detail}`;
  const color = b.charging ? HUD.cyan : levelHue(b.level, HUD.cyan);
  return card(ui)
    .gap(z(ui, 4, 8))
    .child(h_flex().justify_between().items_center().gap(8).child(label(ui, "Battery")).child(reading(ui, summary, b.level === "ok" ? HUD.text : color)))
    .child(cells(z(ui, 10, 16), b.share, color, ui.compact ? { height: 6, gap: 2 } : { height: 10, gap: 4 }))
    .when(ui.compact && Boolean(b.detail), (el) => el.child(note(ui, b.detail)));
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

function limitCard(ui, provider, shown, right, claude = false) {
  const rightColor = claude && ui.usageNote ? HUD.amberSoft : HUD.outline;
  const head = h_flex()
    .justify_between()
    .items_center()
    .gap(8)
    .child(label(ui, provider))
    .child(mono(div().min_w(0).truncate().text_size(z(ui, 11, 12)).text_color(rightColor), ui).child(right));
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
          .when(Boolean(r.reset), (el) => el.child(mono(div().min_w(0).truncate().text_size(12).text_color(HUD.outline), ui).child(r.reset)))
          .child(reading(ui, r.value, limitHue(r))),
      );
    return v_flex().gap(4).child(line).child(cells(10, r.share, limitHue(r), ui.compact ? { height: 6, gap: 2 } : { height: 8, gap: 4 }));
  });
  const activity = claude
    ? ui.sessions ? `${ui.sessions.busy} busy · ${ui.sessions.total} sessions` : "activity unavailable"
    : activityText(ui.activity);
  return card(ui).gap(z(ui, 4, 12)).child(head).children(rows)
    .children(activity.split(" · ").map(line => note(ui, line)));
}

/** The thin rule between the limits and the toolkit, with the ℵ in it. */
const alephRule = (ui) =>
  h_flex()
    .items_center()
    .gap(8)
    .child(div().w(z(ui, 8, 16)).h(1).bg(HUD.track))
    .child(reading(ui, "ℵ", HUD.outline, 11))
    .child(div().flex_1().h(1).bg(HUD.track));

/** "SKILLS 25": a caption and its count. */
const tally = (ui, word, count, color) => h_flex().gap(6).items_baseline().child(label(ui, word)).child(reading(ui, count == null ? "–" : String(count), color));

/** An MCP server: a dot and its name, dimmed when it's set up for one project only (named in the sidebar). */
const server = (ui, m, i) =>
  h_flex()
    .id(`aleph-mcp-${i}`)
    .flex_none()
    .min_w(0)
    .gap(6)
    .items_center()
    .tooltip(m.tip)
    .child(div().flex_none().size(6).rounded(3).bg(m.dim ? `${HUD.outline}66` : HUD.violet))
    .child(reading(ui, m.name, m.dim ? HUD.outline : HUD.textSoft, 11).flex_none())
    .when(ui.compact && Boolean(m.project), (el) => el.child(mono(div().min_w(0).truncate().text_size(11).text_color(HUD.outline), ui).child(`· ${m.project}`)));

/** The names: the user's skills as chips, the other sources counted, the MCP servers. */
function toolkitDetails(ui, t) {
  const wrap = () => h_flex().flex_wrap().gap(z(ui, 4, 6));
  const servers = t.mcp.map((m, i) => server(ui, m, i));
  return v_flex()
    .gap(z(ui, 6, 8))
    .when(t.mine.length > 0, (el) =>
      el.child(
        wrap()
          .children(t.mine.map((name) => tag(ui, name)))
          .when(t.more.length > 0, (w) => w.child(tag(ui, `+${t.more.length}`, HUD.outline).id("aleph-skills-more").tooltip(t.more.join("\n")))),
      ),
    )
    .when(t.groups.length > 0, (el) => el.child(note(ui, t.groups.join(" · "))))
    .child(!servers.length ? note(ui, "No MCP servers set up.") : ui.compact ? v_flex().gap(4).children(servers) : wrap().gap_x(14).children(servers));
}

/** Installed skills and Claude MCP servers. In the sidebar the counts fold the names away. */
export function toolkit(ui) {
  const t = ui.toolkit;
  const foldable = Boolean(t);
  const open = ui.toolkitOpen;
  const caret = foldable ? [reading(ui, open ? "▾" : "▸", HUD.outline, 11)] : [];
  const head = h_flex()
    .id("aleph-toolkit")
    .justify_between()
    .items_center()
    .gap(8)
    .when(Boolean(t), (el) => el.tooltip(t.tooltip))
    .when(foldable, (el) =>
      el
        .cursor_pointer()
        .rounded(2)
        .hover((s) => s.bg(HUD.cardHigh))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          ui.act.toggleToolkit?.();
        }),
    )
    .child(h_flex().gap(6).items_center().children(caret).child(tally(ui, "Skills", t?.skillCount, HUD.cyan)))
    .child(tally(ui, "Claude MCP", t?.mcpCount, HUD.violet));
  const part = card(ui).child(label(ui, "Toolkit")).gap(z(ui, 6, 8)).child(alephRule(ui)).child(head);
  if (!t) return ui.compact ? part : part.child(note(ui, "Reading…"));
  return open ? part.child(toolkitDetails(ui, t)) : part;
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
    .when(ui.compact, (el) => el.cursor_pointer().hover((s) => s.text_color(HUD.text)).on_click(() => act.open()))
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

/** The frame both the dialog and the panel use: the surface, its corner marks, the three sections. */
function hud(ui, id, header) {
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
        .gap(z(ui, 12, 16))
        .child(header)
        .child(
          v_flex()
            .id(`${id}-body`)
            .flex_1()
            .min_h(0)
            .overflow_y_scroll()
            .gap(z(ui, 12, 16))
            .child(limitCard(ui, "Codex", ui.codex.rows, ui.codex.note))
            .child(usage(ui))
            .child(toolkit(ui))
            .child(label(ui, "System"))
            .child(sensors(ui))
            .child(memory(ui))
            .when(Boolean(ui.battery), (el) => el.child(battery(ui)))
        ),
    )
    .when(!ui.compact, (el) => el.children(corners()));
}

/** The dialog: the HUD, full size, with Show in… and close. */
export function dialog(ui) {
  const { act } = ui;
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
  if (c) out.push({ key: "CODEX", value: c.value, level: c.level });
  if (s) out.push({ key: "CLAUDE", value: s.value, level: s.level });
  const cpu = ui.sensors.find((c) => c.id === "cpu");
  if (cpu) out.push({ key: "CPU", value: cpu.value, level: cpu.level });
  else if (ui.headline != null) out.push({ key: "TEMP", value: fmtTemp(ui.headline), level: tempLevel(ui.headline) });
  if (ui.memory) out.push({ key: "MEM", value: `${Math.round(ui.memoryParts[0].share)}%`, level: ui.memory.level });
  return out;
}

/** In the status bar or tab bar: the sphere, ALEPH and a few readings, on its own dark pill. */
export function strip(ui) {
  const { t, act } = ui;
  const items = quickReadings(ui);
  return h_flex()
    .id("aleph-strip")
    .size_full()
    .items_center()
    .justify_end()
    .px(8)
    .when(ui.spot === "status", (el) => el.bg(t.chrome).border_t_1().border_color(t.border))
    .child(
      h_flex()
        .id("aleph-strip-open")
        .h(22)
        .px(8)
        .gap(10)
        .items_center()
        .rounded(4)
        .bg(HUD.surface)
        .cursor_pointer()
        .hover((s) => s.bg(HUD.cardHigh))
        .tooltip([...ui.codex.rows.map(r => `Codex ${r.label} ${r.value} used · ${r.reset} · ${ui.codex.note}`), ...usageTooltip(ui), ...ui.sensors.map(c => `${c.label} ${c.value}`), ...(ui.battery ? [`Battery ${ui.battery.value} · ${ui.battery.detail}`] : []), ui.time].join("\n"))
        .on_click(() => act.open())
        .child(h_flex().gap(6).items_center().child(orb(12)).child(label(ui, NAME, HUD.text)))
        .children(
          items.map((r, i) =>
            h_flex()
              .gap(4)
              .items_center()
              .when(i > 0, (el) => el.child(reading(ui, "·", HUD.outline)))
              .child(reading(ui, r.key, HUD.textSoft))
              .child(reading(ui, r.value, levelHue(r.level, HUD.textSoft))),
          ),
        )
        .child(
          mono(div().id("aleph-more").pl(4).text_size(12).text_color(HUD.outline).hover((s) => s.text_color(HUD.text)), ui)
            .on_click((_e, cx) => {
              cx.stop_propagation();
              act.menu();
            })
            .child("⋯"),
        ),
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
      .p(10)
      .gap(8)
      .items_center()
      .child(orb(18))
      .children(items.filter((r) => r.key !== "MEM").map((r) => reading(ui, r.value, levelHue(r.level, HUD.text), 12)));
  }
  const status = overall(ui);
  const mem = ui.memory ? `${gbNumber(ui.memoryParts[0].value)}/${Math.round(ui.memory.total / 1024 ** 3)} GB` : "–";
  const cols = [
    { key: "CPU", value: items.find((r) => r.key === "CPU" || r.key === "TEMP")?.value ?? "–", color: HUD.text },
    { key: "MEMORY", value: mem, color: HUD.text },
    ...items.filter(r => r.key === "CODEX").map(r => ({ ...r, color: levelHue(r.level, HUD.violet) })),
    { key: "CLAUDE", value: items.find((r) => r.key === "CLAUDE")?.value ?? "–", color: HUD.cyan },
  ];
  return frame
    .p(16)
    .gap(12)
    .justify_between()
    .child(
      h_flex()
        .justify_between()
        .items_center()
        .child(h_flex().gap(8).items_center().child(orb(18)).child(wordmark(ui, 14)))
        .child(reading(ui, STATUS_WORD[status], levelHue(status))),
    )
    .child(
      h_flex()
        .gap(8)
        .p(8)
        .rounded(4)
        .bg(HUD.card)
        .children(cols.map((c) => v_flex().flex_1().min_w(0).child(label(ui, c.key)).child(reading(ui, c.value, c.color)))),
    )
    .child(h_flex().justify_end().gap(8).child(chip("aleph-open", "Open", HUD.cyan, act.open, ui)).child(chip("aleph-more", "⋯", HUD.textSoft, act.menu, ui)));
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
      .when(state.enabled, (el) => el.cursor_pointer().hover((h) => h.bg(t.hover)).on_click(() => act.place(s.id)))
      .when(!state.enabled, (el) => el.opacity(0.45).tooltip("This layout has no place for it"))
      .child(div().w(14).text_size(12).text_color(t.accent).child(state.on ? "✓" : ""))
      .child(div().flex_1().text_size(12.5).text_color(t.foreground).child(s.label));
  });
  return v_flex()
    .size_full()
    .p(6)
    .gap(2)
    .bg(t.popover)
    .child(div().px(10).py(6).text_size(11).text_color(t.dim).child("Show Aleph in"))
    .children(rows)
    .when(Boolean(ui.note), (el) => el.child(div().px(10).pt(6).text_size(11).text_color(t.dim).child(ui.note)));
}

/** The menu's size for its rows, so the popup fits it. */
export const MENU_SIZE = { width: 240, height: 6 * 2 + 26 + SPOTS.length * 30 + 44 };
