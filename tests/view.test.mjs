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
  for (const gone of ["TERMINALS", "Wired", "Compressed", "pressure"]) assert.ok(!text.includes(gone), `still shows ${gone}`);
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
      for (const bit of ["CODEX", "PLUS", "just now", "32%", "81%", "resets in 10m", "resets in 20m"]) assert.ok(text.includes(bit), bit);
    }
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
