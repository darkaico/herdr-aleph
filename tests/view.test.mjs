import { Feed } from "../mods/herdr-aleph/feed.js";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { textOf } from "gpui-kit";
import { state } from "herdr";
import Aleph from "../mods/herdr-aleph/main.js";
import { mainLayout } from "./fixtures-layout.mjs";

const cx = { timer: { every() {} }, notify() {}, spawn() {} };
const SENSORS = { cpu: 37.4, cpu_avg: 36.6, gpu: null, soc: 37, ssd: 34, battery: 33.2, fan: { rpm: 0, fraction: 0 } };

function view(p = null) {
  state.props = p;
  const v = new Aleph();
  v.init({}, cx);
  v.now = new Date(2026, 0, 1, 9, 5);
  return v;
}

function find(node, id) {
  if (!node?.kids) return;
  if (node.styles.some(([key, value]) => key === "id" && value === id)) return node;
  for (const child of node.kids) {
    const match = find(child, id);
    if (match) return match;
  }
}

beforeEach(() => {
  state.placement = null;
  state.layout = mainLayout();
  state.shared = { layout: "my-main" };
  state.calls = [];
});

test("as an overlay it's the dialog: name, greeting, time", () => {
  const v = view({ overlay: "o1" });
  assert.equal(v.variant(), "dialog");
  const text = textOf(v.render()).replaceAll("\u2009", "");
  assert.match(text, /ALEPH/);
  assert.match(text, /Good morning\./);
  assert.match(text, /09:05/);
});

test("it picks its look from where it was put", () => {
  assert.equal(view({ spot: "left" }).variant(), "panel");
  assert.equal(view({ spot: "right" }).variant(), "panel");
  assert.equal(view({ spot: "status" }).variant(), "strip");
  assert.equal(view({ spot: "tabs" }).variant(), "strip");
  state.placement = { edge: "right", hovered: false };
  assert.equal(view({ spot: "float" }).variant(), "drawer");
});

test("the menu lists every place and checks the ones in use", () => {
  state.layout = { ...mainLayout(), floating: [{ id: "aleph-float", content: { mod: "herdr-aleph", props: { spot: "float" } } }] };
  const v = view({ view: "menu", overlay: "o2" });
  const text = textOf(v.render());
  for (const label of ["Left sidebar", "Right sidebar", "Status bar", "Tab bar", "Floating drawer"]) assert.match(text, new RegExp(label));
  assert.equal(v.spotStates().float.on, true);
  assert.equal(v.spotStates().left.on, false);
});

test("placing sets the layout with Aleph added", () => {
  view({ view: "menu" }).place("tabs");
  const [name, args] = state.calls.at(-1);
  assert.equal(name, "layout.set");
  assert.ok(JSON.stringify(args.layout).includes("aleph-tabs"));
});

test("on one of Herdr's own layouts it clones first", () => {
  state.shared = { layout: "main" };
  view({ view: "menu" }).place("left");
  assert.deepEqual(state.calls.map((c) => c[0]), ["layout.clone", "layout.set"]);
  assert.deepEqual(state.calls[0][1], { name: "main", as: "main-aleph" });
});

test("the dialog shows sensors and memory, and no terminals", () => {
  const v = view({ overlay: "o1" });
  v.feed.sensors = SENSORS;
  const G = 1024 ** 3;
  v.feed.memory = { total: 48 * G, used: 25.1 * G, app: 20.8 * G, wired: 3.1 * G, compressed: 1.2 * G, free: 22.9 * G, pressure: 12, level: "ok" };
  const text = textOf(v.render());
  for (const bit of ["MEMORY", "25.1 GB used · 22.9 GB free", "TEMPERATURE", "CPU", "37°C", "BATTERY", "33°C", "NORMAL"]) {
    assert.ok(text.includes(bit), `missing ${bit}`);
  }
  assert.doesNotMatch(text, /TERMINALS/);
  assert.match(text, /Apps 20.8 GB Wired 3.1 GB Compressed 1.2 GB Pressure Normal/);
  v.feed.memory.level = "hot";
  assert.match(textOf(view({ spot: "right" }).render()), /Pressure Critical/);
  v.feed.memory = null;
});

test("the status bar shows the CPU temperature", () => {
  const v = view({ spot: "status" });
  v.feed.sensors = SENSORS;
  const text = textOf(v.render());
  assert.match(text, /CPU 37°C/);
});

test("Claude usage shows as a section in the dialog and a chip in the bars", () => {
  const usage = { session: { pct: 42, resetsAt: new Date(2026, 0, 1, 11, 20).getTime() }, week: { pct: 80, resetsAt: null } };
  const dialog = view({ overlay: "o1" });
  dialog.feed.usage = usage;
  dialog.feed.usageError = null;
  const text = textOf(dialog.render());
  for (const bit of ["CLAUDE", "Session", "42%", "resets in 2h 15m", "Week", "80%"]) assert.ok(text.includes(bit), `missing ${bit}`);
  assert.match(textOf(view({ spot: "status" }).render()), /CLAUDE 42%/);
  dialog.feed.usage = null;
  dialog.feed.usageError = "Open Claude Code to refresh its sign-in.";
  const failed = textOf(view({ overlay: "o1" }).render());
  assert.match(failed, /refresh its sign-in/);
  // No reading yet: the limits still show, empty.
  for (const bit of ["Session", "Week", "–"]) assert.ok(failed.includes(bit), `missing ${bit}`);
});

test("the battery shows its charge, and hides on a Mac without one", () => {
  const v = view({ overlay: "o1" });
  v.feed.battery = { pct: 75, state: "discharging", minutes: 110, onAC: false };
  assert.match(textOf(find(v.render(), "aleph-resources")), /75%.*1h 50m left/);
  v.width = 480;
  assert.ok(textOf(v.render()).includes("75% · 1h 50m left"));
  const panel = view({ spot: "left" });
  assert.ok(textOf(panel.render()).includes("1h 50m left"));
  panel.feed.battery = null;
  const bare = textOf(view({ overlay: "o1" }).render());
  assert.ok(!bare.includes("1h 50m"));
});

test("Codex shows plan, age and resets in both panels and a labeled bar reading", () => {
  const dialog = view({ overlay: "o1" });
  const at = dialog.now.getTime();
  dialog.feed.codex = { at, plan: "PLUS", limits: {
    session: { pct: 32, resetsAt: at + 600000 },
    week: { pct: 81, resetsAt: at + 1200000 },
  }};
  try {
    for (const v of [dialog, view({ spot: "left" })]) {
      const text = textOf(v.render());
      for (const bit of ["CODEX", "PLUS", "just now", "32%", "81%", "10m", "20m"]) assert.ok(text.includes(bit), bit);
    }
    assert.match(textOf(view({ overlay: "o1" }).render()), /resets in 10m/);
    assert.doesNotMatch(textOf(view({ spot: "left" }).render()), /resets in 10m/);
    assert.match(textOf(view({ spot: "status" }).render()), /CODEX 32%/);
  } finally {
    dialog.feed.codex = null;
  }
});

import { strip } from "../mods/herdr-aleph/views.js";

test("provider readings precede tools and system data", () => {
  for (const props of [{ spot: "left" }, { overlay: "o1" }]) {
    const v = view(props);
    assert.match(textOf(v.render()), /CODEX.*CLAUDE.*TOOLKIT.*SYSTEM/s);
    for (const spot of ["status", "tab"]) {
      const ui = { ...v.ui(), spot, usage: [{ id: "session", label: "Session", value: "2%" }],
        codex: { rows: [{ id: "session", label: "Session", value: "1%" }] },
        sensors: [{ id: "cpu", value: "42°C" }], memory: {}, memoryParts: [{ share: 50 }] };
      assert.match(textOf(strip(ui)), /CODEX.*CLAUDE.*CPU.*MEM/s);
    }
  }
});

test("Wi-Fi stays in expanded System views even when the name is hidden", () => {
  for (const props of [{ overlay: "dialog" }, { spot: "left" }, { spot: "status" }]) {
    const v = view(props);
    v.feed.deps.wifi = true;
    v.feed.wifi.info = { device: "en8", signal: -52, band: "5 GHz" };
    v.feed.wifi.history = [{ down: 843, up: 1 }, { down: 840, up: 4 }];
    v.feed.wifi.result = { down: 260, up: 170, time: Date.now(), latency: 18 };
    const text = textOf(v.render());
    if (props.spot === "status") assert.doesNotMatch(text, /Run speed test/);
    else {
      assert.match(text, /TEMPERATURE.*MEMORY.*WI-FI.*60s.*Connected/s);
      assert.match(text, /18 ms idle/);
      assert.match(text, /840.0 Mbps.*Peak 843.0 Mbps.*Peak 4.0 Mbps/);
      assert.match(text, /4.0 Mbps/);
      v.feed.wifi.info.ssid = "Example Wi-Fi";
      assert.match(textOf(v.render()), /Example Wi-Fi/);
      assert.match(text, /Run speed test/);
      v.feed.wifi.info = { state: "Disconnected" };
      assert.match(textOf(v.render()), /Disconnected/);
    }
  }
});

test("keyboard folding keeps the sidebar summary and leaves the dialog expanded", () => {
  const panel = view({ spot: "right" });
  panel.feed.sensors = SENSORS;
  const header = find(panel.render(), "fold-System");
  assert.ok(header.styles.some(([key]) => key === "focus"));
  const press = header.styles.find(([key]) => key === "on_key_down")[1];
  press({ keystroke: "enter" }, { stop_propagation() {} });
  const collapsed = textOf(panel.render());
  assert.match(collapsed, /▸ SYSTEM 37°C/);
  assert.doesNotMatch(collapsed, /MEMORY/);
  assert.match(textOf(view({ overlay: "o1" }).render()), /MEMORY/);
  assert.doesNotMatch(textOf(view({ spot: "left" }).render()), /MEMORY/);
  panel.feed.sensors = null;
});

test("drawer labels identify each quota in both states", () => {
  const v = view({ spot: "float" });
  v.feed.codex = { at: v.now.getTime(), plan: "PLUS", limits: { session: { pct: 32, resetsAt: v.now.getTime() + 600000 }, week: { pct: 45, resetsAt: null } } };
  v.feed.usage = { session: { pct: 42, resetsAt: null } };
  v.feed.sensors = SENSORS;
  try {
    v.feed.activity = { running: 2 };
    v.feed.sessions = { busy: 1, total: 1, idle: 0 };
    for (const hovered of [false, true]) {
      state.placement = { edge: "right", hovered };
      assert.match(textOf(v.render()), /CODEX 32%.*CLAUDE 42%.*CPU 37°C/);
      assert.equal(textOf(v.render()).includes("3 active"), hovered);
    }
  } finally {
    v.feed.activity = v.feed.sessions = v.feed.codex = v.feed.usage = v.feed.sensors = null;
  }
});

test("Claude sidebar shows cached age and counts only confirmed activity", () => {
  const panel = view({ spot: "right" });
  const feed = panel.feed;
  const { usageAt, usageError, sessions, usage } = feed;
  try {
    feed.usageAt = panel.now.getTime() - 180000;
    feed.usage = { session: { pct: 27, resetsAt: null } };
    feed.usageError = "Claude is rate limiting usage reads.";
    feed.sessions = { busy: 0, idle: 1, total: 2 };
    const text = textOf(panel.render());
    assert.match(text, /Rate limited · 3m ago.*27%.*1 idle 1 unknown/s);
    assert.doesNotMatch(text, /0 busy/);
    assert.match(textOf(view({ overlay: "o1" }).render()), /Claude is rate limiting usage reads/);
  } finally {
    Object.assign(feed, { usageAt, usageError, sessions, usage });
  }
});

test("quota pace is hidden on failed reads and when usage is on pace", () => {
  const v = view({ spot: "left" });
  const { usage, usageError } = v.feed;
  try {
    v.feed.usage = { session: { pct: 72, resetsAt: v.now.getTime() + 150 * 60000 } };
    v.feed.usageError = null;
    assert.match(textOf(v.render()), /Above pace · 50% elapsed/);
    v.feed.usageError = "Read failed";
    assert.doesNotMatch(textOf(v.render()), /Above pace/);
    v.feed.usageError = null;
    v.feed.usage.session.pct = 50;
    assert.doesNotMatch(textOf(v.render()), /Above pace/);
  } finally {
    Object.assign(v.feed, { usage, usageError });
  }
});

test("dialog pairs providers only when both cards fit", () => {
  const v = view({ overlay: "o1" });
  const { feed } = v;
  const { usage, codex, usageError } = feed;
  const session = { pct: 32, resetsAt: v.now.getTime() + 600000 };
  try {
    feed.codex = { at: v.now.getTime(), plan: "PLUS", limits: { session } };
    feed.usage = { session, week: session };
    feed.usageError = null;
    const columns = () => Boolean(find(v.render(), "aleph-providers"));
    assert.equal(columns(), true);
    v.width = 500;
    assert.equal(columns(), false);
    v.width = 560;
    feed.usageError = "Read failed";
    assert.equal(columns(), false);
    feed.usageError = null;
    feed.usage.opus = session;
    assert.equal(columns(), false);
  } finally {
    Object.assign(feed, { usage, codex, usageError });
  }
});

test("resizing either bar prioritizes provider readings and preserves the open control", () => {
  for (const spot of ["tabs", "status"]) {
    const v = view({ spot });
    const base = v.ui();
    const session = { id: "session", label: "Session", value: "32%", share: 32 };
    v.ui = () => ({ ...base, width: v.width, usage: [session], codex: { rows: [session] }, sensors: [{ id: "cpu", value: "42°C" }] });
    const resize = v.render().styles.find(([key]) => key === "on_size_change")[1];
    let redraws = 0;
    const at = width => {
      resize({ width }, { notify() { redraws++; } });
      const root = v.render();
      assert.ok(find(root, "aleph-strip-open"));
      return textOf(root);
    };
    assert.match(at(460), /ALEPH.*CODEX.*CLAUDE.*CPU/);
    assert.match(at(300), /CX 32%.*CL 32%.*CPU/);
    assert.match(at(210), /CX 32%.*CL 32%/);
    assert.doesNotMatch(at(210), /CPU/);
    assert.doesNotMatch(at(60), /32%/);
    assert.equal(redraws, 4);
  }
});

function click(v, id) {
  const button = find(v.render(), id);
  assert.ok(button, id);
  button.styles.find(([key]) => key === "on_click")[1]({}, { stop_propagation() {} });
}

test("Customize persists order, density and visibility across placements and resets an empty layout", () => {
  click(view({ view: "menu", overlay: "popup" }), "aleph-customize");
  const options = view(state.calls.at(-1)[1].props);
  click(options, "up-Claude");
  click(options, "density-Compact");
  click(options, "bar-Memory");
  assert.doesNotMatch(textOf(find(options.render(), "bar-preview")), /RAM/);
  for (const props of [{ spot: "left" }, { overlay: "dialog" }]) {
    const v = view(props);
    assert.match(textOf(v.render()), /CLAUDE.*CODEX/);
    assert.equal(v.ui().prefs.density, "Compact");
  }
  const settings = view({ view: "customize" });
  for (const key of settings.ui().prefs.order) click(settings, "show-" + key);
  const empty = view({ spot: "right" });
  assert.match(textOf(empty.render()), /No sections visible/);
  click(empty, "aleph-more");
  click(view({ view: "customize" }), "reset");
  const restored = view({ spot: "right" });
  assert.match(textOf(restored.render()), /CODEX.*CLAUDE.*TOOLKIT/);
  assert.equal(restored.ui().prefs.density, "Balanced");
  assert.ok(restored.ui().prefs.bar.includes("Memory"));
});

test("privacy excludes network and tool names from text, accessible labels and tooltips", () => {
  state.shared["herdr-aleph.toolkit-category"] = "skills";
  click(view({ view: "customize" }), "privacy");
  for (const props of [{ spot: "right" }, { overlay: "dialog" }]) {
    const v = view(props);
    v.feed = { ...v.feed, wifi: { info: { device: "en8", ssid: "SecretNetwork", signal: -52 }, history: [] },
      toolkit: { skills: [{ name: "SecretTool", source: "SecretPath", disabled: true }], defaults: ["SecretModel"] } };
    const root = v.render();
    function inspect(node) {
      assert.doesNotMatch(JSON.stringify(node.styles), /Secret/);
      for (const child of node.kids) if (child?.kids) inspect(child);
    }
    inspect(root);
    assert.doesNotMatch(textOf(root), /Secret/);
    assert.match(textOf(root), /SKILLS 1.*Claude · 1.*Connected.*-52 dBm/);
  }
});

test("custom metrics stay available in narrow bar tooltips", () => {
  const options = view({ view: "customize" });
  for (const key of [...options.ui().prefs.bar, "Battery", "Wi-Fi", "Active agents"]) click(options, "bar-" + key);
  for (const spot of ["tabs", "status"]) {
    const v = view({ spot });
    v.feed = { ...v.feed, battery: { pct: 80 }, wifi: { history: [{ down: 4, up: 2 }] },
      activity: { running: 2 }, sessions: { busy: 1 }, sensors: SENSORS };
    v.width = 440;
    assert.match(textOf(v.render()), /BAT 80%.*Wi-Fi ↓4.0 ↑2.0.*ACT 3/);
    v.width = 80;
    const bar = find(v.render(), "aleph-strip-open");
    assert.doesNotMatch(textOf(bar), /80%/);
    const tip = bar.styles.find(([key]) => key === "tooltip")[1];
    assert.match(tip, /Battery 80%.*Wi-Fi ↓4.0 ↑2.0 Mbps.*3 active/s);
    assert.doesNotMatch(tip, /CPU|Claude|Codex/);
  }
});

test("folded panels and closed drawers skip hidden work without starving open placements", async () => {
  const panel = view({ spot: "left" });
  const calls = [];
  const feed = new Feed({ now: () => 100000, wifi: true, sensorsBin: "test" });
  feed.battery = { pct: 80 };
  for (const key of ["Sensors", "Usage", "Codex", "Memory", "Activity", "Sessions", "Battery", "Toolkit"]) {
    feed["poll" + key] = () => calls.push(key);
  }
  feed.wifi.poll = async () => calls.push("Wi-Fi");
  const poll = async v => {
    v.feed = feed;
    let pending;
    v.tick({ spawn(fn) { pending = fn(cx); } });
    await pending;
    return calls.splice(0).sort();
  };
  for (const key of ["System", "Claude", "Codex"]) panel.ui().act.section("fold-" + key, true);
  assert.deepEqual(await poll(panel), ["Codex", "Sensors", "Toolkit", "Usage"]);
  assert.deepEqual(await poll(view({ overlay: "dialog" })),
    ["Activity", "Battery", "Codex", "Memory", "Sensors", "Sessions", "Toolkit", "Usage", "Wi-Fi"]);
  state.placement = { hovered: false };
  const drawer = view({ spot: "float" });
  assert.deepEqual(await poll(drawer), ["Codex", "Sensors", "Usage"]);
  state.placement.hovered = true;
  assert.deepEqual(await poll(drawer), ["Activity", "Codex", "Memory", "Sensors", "Sessions", "Usage"]);
});

test("Toolkit grouping is reused until its source or filter changes and skipped in bars", () => {
  const panel = view({ spot: "left" });
  panel.feed = { ...panel.feed, toolkit: { skills: [{ name: "Example" }] } };
  const first = panel.ui().toolkit;
  assert.equal(panel.ui().toolkit, first);
  panel.ui().act.filter("Codex");
  assert.equal(panel.ui().toolkit.sections[0].items.length, 0);
  panel.feed.toolkit = { skills: [{ name: "New", provider: "Codex" }] };
  assert.equal(panel.ui().toolkit.sections[0].items[0].name, "New");
  state.props = { spot: "tabs" };
  assert.equal(panel.ui().toolkit, null);
});
