import { codexView } from "./codex.js";
// herdr-aleph: a personal assistant for Herdr. One mod, several looks: it reads
// where it was put (a sidebar, a bar, a floating drawer, a dialog, its menu) and
// draws to fit.

import { View } from "gpui-kit";
import {
  theme,
  settings,
  props,
  placement,
  layout,
  layouts,
  shared,
  setShared,
  run,
  openOverlay,
  closeOverlay,
  readTextFile,
  writeTextFile,
  appHome,
  home,
  exec,
  window,
  checking,
} from "herdr";
import { greeting, clock } from "./greeting.js";
import { MOD, SPOTS, spotsIn, canPlace, toggleSpot, copyName } from "./placement.js";
import { sharedFeed } from "./feed.js";
import { readingAge, sensorChips, headlineTemp, memoryParts, usageRows, batteryView, toolkitView } from "./system.js";
import { preferences, visibleSections, systemGroup, DEFAULT_BAR } from "./preferences.js";
import * as views from "./views.js";

// Herdr's own layouts are read-only; installed.json says which they are. Until it's read:
const SHIPPED = ["main", "terminals", "win98"];
const TICK = 1000;
const PREFS = "herdr-aleph.preferences";
const current = () => preferences(shared(PREFS));
const TOOLKIT_CATEGORY = "herdr-aleph.toolkit-category";

/** The last Claude usage reading, kept in Herdr's data folder for this mod. */
function usageStore() {
  const path = `${appHome()}/data/${MOD}/usage.json`;
  return { read: () => readTextFile(path), write: (text, expected) => writeTextFile(path, text, expected) };
}

export default class Aleph extends View {
  init(_props, cx) {
    this.now = new Date();
    this.shipped = new Set(SHIPPED);
    this.seen = null;
    if (!checking()) cx.spawn(async () => {
      const text = await readTextFile(`${appHome()}/installed.json`).catch(() => null);
      try {
        if (text) this.shipped = new Set(Object.keys(JSON.parse(text)).filter((k) => k.startsWith("layout:")).map((k) => k.slice(7)));
      } catch {
        // keep the fallback list
      }
    });
    if (["menu", "customize"].includes(props()?.view)) return;

    this.feed = sharedFeed(this.deps());
    if (checking()) {
      // Exercise the populated sidebar, including quota markers, without live polling.
      const at = this.now.getTime();
      const session = { pct: 72, resetsAt: at + 150 * 60000 };
      this.feed.codex = { at, plan: "Example", limits: { session } };
      this.feed.usage = { session };
      return;
    }
    cx.timer.every(TICK, (cx) => this.tick(cx));
    this.tick(cx);
  }

  deps() {
    const mac = (window()?.platform ?? "macos") === "macos";
    return {
      exec,
      now: () => Date.now(),
      wifi: mac && !checking(),
      sensorsBin: mac ? `${appHome()}/mods/${MOD}/bin/aleph-sensors` : null,
      inventoryPath: mac && !checking() ? `${appHome()}/mods/${MOD}/inventory.mjs` : null,
      activityPath: mac && !checking() ? `${appHome()}/mods/${MOD}/activity.mjs` : null,
      codexHome: mac && !checking() ? home() : null,
      usage: !checking(), // no network call while `herdr-app check` loads the mod
      store: checking() ? null : usageStore(),
      home: checking() ? null : home(), // the skills and MCP servers Claude Code has
      readText: (path) => readTextFile(path),
    };
  }

  // Poll what's due (the feed skips what another copy just did) and redraw only
  // when something shown changed: every redraw repaints the whole window.
  tick(cx) {
    if (window() && window().visible === false) return;
    const variant = this.variant();
    const prefs = current();
    const panel = variant === "panel";
    const expanded = panel || variant === "dialog";
    const drawerOpen = variant === "drawer" && placement()?.hovered;
    const folded = key => panel && shared("aleph-section-fold-" + key);
    let metrics = expanded ? visibleSections(prefs) : variant === "strip" ? prefs.bar : DEFAULT_BAR;
    if (variant === "drawer" && !drawerOpen) metrics = metrics.filter(key => key !== "Memory");
    if (folded("System")) {
      const group = systemGroup(metrics.filter(key => (key !== "Battery" || this.feed.battery)
        && (key !== "Wi-Fi" || this.feed.deps.wifi)));
      metrics = metrics.filter(key => key === "Temperature" || !group.includes(key));
    }
    const activity = expanded || drawerOpen || metrics.includes("Active agents");
    cx.spawn(async (cx) => {
      await this.feed.poll({ memory: expanded, metrics, activity, folded });
      const now = new Date();
      const key = `${clock(now)}:${this.feed.version}`;
      if (key === this.seen) return;
      this.seen = key;
      this.now = now;
      cx.notify();
    });
  }

  /** Which look to draw. */
  variant() {
    const p = props() ?? {};
    if (p.view === "menu" || p.view === "customize") return p.view;
    if (p.overlay) return "dialog";
    if (placement()) return "drawer";
    if (p.spot === "status" || p.spot === "tabs") return "strip";
    if (p.spot === "left" || p.spot === "right") return "panel";
    return "dialog";
  }

  layoutName() {
    const name = shared("layout");
    return typeof name === "string" ? name : null;
  }

  readOnlyLayout() {
    const name = this.layoutName();
    return Boolean(name && this.shipped.has(name));
  }

  spotStates() {
    const tree = layout();
    const on = spotsIn(tree);
    return Object.fromEntries(SPOTS.map((s) => [s.id, { on: on.has(s.id), enabled: on.has(s.id) || canPlace(tree, s.id) }]));
  }

  /** Show or hide Aleph at `spot` in the shown layout. */
  place(spot) {
    let tree = layout();
    if (this.readOnlyLayout()) {
      // Nothing of ours can be in a shipped layout, so this is an add: do it in a personal copy.
      const name = this.layoutName();
      run("layout.clone", { name, as: copyName(name, layouts()) });
      tree = layout();
    }
    const next = toggleSpot(tree, spot);
    if (next) run("layout.set", { layout: next });
  }

  toolkit(filter) {
    const source = this.feed?.toolkit;
    if (!source) return null;
    if (source !== this.inventory || filter !== this.tools?.filter) {
      this.inventory = source;
      this.tools = toolkitView(source, filter);
    }
    return this.tools;
  }

  ui() {
    const s = settings() ?? {};
    const p = props() ?? {};
    const sensors = this.feed?.sensors ?? null;
    const prefs = current();
    const expanded = ["panel", "dialog"].includes(this.variant());
    return {
      prefs,
      t: theme(),
      mono: s.font_family ?? null,
      spot: p.spot ?? null,
      width: this.width,
      greeting: greeting(this.now),
      time: clock(this.now),
      placement: placement(),
      wifi: this.feed?.deps.wifi ? this.feed.wifi : null,
      sensors: sensorChips(sensors),
      sensorsNote: !this.feed?.deps.sensorsBin ? "Sensors are read on macOS only." : this.feed?.error ? "Couldn't read the sensors. Run `pnpm build` in herdr-aleph." : null,
      headline: headlineTemp(sensors),
      memory: this.feed?.memory ?? null,
      memoryParts: memoryParts(this.feed?.memory),
      memoryNote: !this.feed?.deps.sensorsBin ? "Memory is read on macOS only." : null,
      battery: batteryView(this.feed?.battery),
      sessions: this.feed?.sessions,
      activity: this.feed?.activity,
      codex: codexView(this.feed?.codex, this.now.getTime()),
      usage: usageRows(this.feed?.usage, this.now.getTime()),
      usageAge: this.feed?.usageAt != null ? readingAge(this.feed.usageAt, this.now.getTime()) : null,
      usageNote: this.feed?.usageError ?? null,
      toolkit: expanded && !prefs.hidden.includes("Toolkit") ? this.toolkit(shared("aleph-filter") || "All") : null,
      sectionState: key => shared("aleph-section-" + key),
      category: shared(TOOLKIT_CATEGORY),
      act: {
        speed: cx => cx.spawn(async () => {
          const pending = this.feed.wifi.test(this.feed.deps);
          this.feed.version++;
          await pending;
          this.feed.version++;
        }),
        open: () => run("mod.open", { name: MOD }),
        close: () => p.overlay && closeOverlay(p.overlay),
        menu: () => openOverlay({ mod: MOD, kind: "popup", ...views.MENU_SIZE, props: { view: "menu" } }),
        place: (spot) => this.place(spot),
        filter: value => setShared("aleph-filter", value),
        section: (key, value) => setShared("aleph-section-" + key, value),
        category: key => setShared(TOOLKIT_CATEGORY, shared(TOOLKIT_CATEGORY) === key ? "" : key),
      },
    };
  }

  render() {
    const variant = this.variant();
    if (variant === "customize") {
      return views.customize({
        ...this.ui(),
        save: patch => setShared(PREFS, preferences(patch ? { ...current(), ...patch } : null)),
      });
    }
    if (variant === "menu") {
      const name = this.layoutName();
      return views.menu({
        t: theme(),
        spots: this.spotStates(),
        note: this.readOnlyLayout() ? `Herdr's layouts are read-only: picking one makes a copy (${copyName(name, layouts())}).` : null,
        act: {
          place: (spot) => this.place(spot),
          customize: () => {
            if (props()?.overlay) closeOverlay(props().overlay);
            openOverlay({ mod: MOD, kind: "dialog", width: 400, height: 620, props: { view: "customize" } });
          },
        },
      });
    }
    const ui = this.ui();
    if (checking() || variant === "panel") return views.panel(ui);
    if (variant === "drawer") return views.drawer(ui);
    const root = variant === "strip" ? views.strip(ui) : views.dialog(ui);
    return root.on_size_change(({ width }, cx) => {
      if (width > 0 && width !== this.width) {
        this.width = width;
        cx.notify();
      }
    });
  }
}
