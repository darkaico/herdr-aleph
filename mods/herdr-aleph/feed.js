import { SECTIONS, DEFAULT_BAR } from "./preferences.js";
import { Wifi } from "./wifi.js";
import { CODEX_SCRIPT, parseCodex } from "./codex.js";
// Where the readings come from, polled gently and shared by every copy that
// loads this module: a copy calls `feed.poll()` on its timer, and a poll that
// another copy already did recently costs nothing.

const SESSIONS_SCRIPT = `
  [ -r "$1" ] && [ -x "$1" ] || exit 1
  dir=$1
  set --
  for f in "$dir"/*.json; do
    [ -f "$f" ] || continue
    pid=\${f##*/}
    pid=\${pid%.json}
    case "$pid" in *[!0-9]*|"") continue;; esac
    kill -0 "$pid" 2>/dev/null || continue
    set -- "$@" "$f"
  done
  [ "$#" -gt 0 ] || exit 0
  exec jq -r 'select(.cwd) | if .status == "busy" then "busy" elif .status == "idle" then "idle" else "other" end' "$@"
`;
import { parseSensors, memoryFrom, memoryParts, fmtGb, parseUsage, parseBattery, claudePlugins, parseSkillPaths, parseMcp } from "./system.js";

const SENSORS_EVERY = 5000;
const MEMORY_EVERY = 3000;
const USAGE_EVERY = 60000;
const BATTERY_EVERY = 15000;
const TOOLKIT_EVERY = 60000;
const SESSIONS_EVERY = 10000; // agents go busy and idle often; reading them is a few tiny files

// Report the shell's Codex root alongside discovered skill paths.
export const SKILLS_SCRIPT = 'printf "codex=%s/skills\\n" "${CODEX_HOME:-$HOME/.codex}"; set -- "$@" "${CODEX_HOME:-$HOME/.codex}/skills"; for d in "$@"; do find -L "$d" -maxdepth 4 -name SKILL.md 2>/dev/null; done; true';

// Claude Code's sign-in (the Keychain on macOS, a file elsewhere) → the usage endpoint.
// The token travels on stdin into curl's `-H @-`, so it's never in a process's arguments.
export const USAGE_SCRIPT = [
  "{ security find-generic-password -s 'Claude Code-credentials' -w 2>/dev/null || cat \"$HOME/.claude/.credentials.json\" 2>/dev/null; }",
  "| sed -n 's/.*\"accessToken\" *: *\"\\([^\"]*\\)\".*/Authorization: Bearer \\1/p'",
  "| curl -sS --max-time 10 -w '\\n%{http_code}' -H @- -H 'anthropic-beta: oauth-2025-04-20' https://api.anthropic.com/api/oauth/usage",
].join(" ");

export class Feed {
  /**
   * deps: { exec, now, sensorsBin, usage: boolean, store?, home?, readText? }
   * home + readText (path → text|null) turn on the skills and MCP reading.
   * store: { read(): Promise<string|null>, write(text, expected): Promise } keeps the last
   * usage reading between loads, so a freshly opened copy shows it and doesn't ask again.
   */
  constructor(deps) {
    this.deps = deps;
    this.sensors = null;
    this.wifi = new Wifi();
    this.memory = null; // {total, used, app, wired, compressed, free, pressure, level}, bytes
    this.battery = null; // {pct, state, minutes, onAC}, or null without a battery
    this.error = null; // the sensor reader's last failure, if it's failing
    this.usage = null; // {session: {pct, resetsAt}, week, opus?, sonnet?}
    this.usageError = null; // why the last usage read failed, said for people
    this.toolkit = null; // {skills: [{name, source}], mcp: [{name, scope, project?}]}
    this.sessions = null;
    this.codex = null;
    this.activity = null;
    this.at = { activity: 0, codex: 0, sensors: 0, memory: 0, usage: 0, battery: 0, toolkit: 0, sessions: 0 };
    this.busy = { activity: false, codex: false, sensors: false, memory: false, usage: false, battery: false, toolkit: false, sessions: false };
    this.version = 0; // bumps when anything shown changed
    this.restored = false; // whether the saved usage reading has been read back
    this.saved = null; // the store's text as last read or written
  }

  due(kind, every) {
    return !this.busy[kind] && this.deps.now() - this.at[kind] >= every;
  }

  async run(kind, every, body) {
    if (!this.due(kind, every)) return;
    this.busy[kind] = true;
    this.at[kind] = this.deps.now();
    try {
      await body();
    } catch (e) {
      if (kind === "memory" && this.memory) {
        this.memory = null;
        this.version++;
      }
      if (kind === "sensors") this.error = String(e?.message ?? e);
      if (kind === "usage") this.setUsageError("Couldn't reach Claude.");
    } finally {
      this.busy[kind] = false;
    }
  }

  changed(before, after) {
    if (JSON.stringify(before) !== JSON.stringify(after)) this.version++;
  }

  /** Compact placements refresh memory less often and skip expanded details. */
  async poll({ memory = true, activity = memory, folded = () => false,
    metrics = memory ? SECTIONS : DEFAULT_BAR } = {}) {
    const jobs = [];
    const needs = key => metrics.includes(key);
    if (needs("Temperature")) jobs.push(this.pollSensors());
    if (needs("Claude")) jobs.push(this.pollUsage());
    if (needs("Codex")) jobs.push(this.pollCodex());
    if (needs("Wi-Fi") && this.deps.wifi) jobs.push(this.wifi.poll(this.deps, !folded("Wi-Fi")).then(updated => { if (updated) this.version++; }));
    if (needs("Memory") && this.deps.sensorsBin) jobs.push(this.pollMemory(memory ? MEMORY_EVERY : 15000));
    if (activity && !folded("Codex") && (needs("Active agents") || needs("Codex"))) jobs.push(this.pollActivity());
    if (activity && !folded("Claude") && (needs("Active agents") || needs("Claude"))) jobs.push(this.pollSessions());
    if (needs("Battery")) jobs.push(this.pollBattery());
    if (needs("Toolkit")) jobs.push(this.pollToolkit());
    await Promise.all(jobs);
  }

  pollSensors() {
    return this.run("sensors", SENSORS_EVERY, async () => {
      if (!this.deps.sensorsBin) return;
      const r = await this.deps.exec(this.deps.sensorsBin, [], { timeout: 5000 });
      const next = r.code === 0 ? parseSensors(r.stdout) : null;
      this.error = r.code === 0 ? null : r.stderr.trim() || `aleph-sensors exited ${r.code}`;
      this.changed(this.sensors, next);
      this.sensors = next;
    });
  }

  pollActivity() {
    if (!this.deps.activityPath) return;
    return this.run("activity", SESSIONS_EVERY, async () => {
      let next = null;
      try {
        const result = await this.deps.exec("sh", ["-c", 'PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"; exec node "$1"', "sh", this.deps.activityPath], { timeout: 5000 });
        if (result.code === 0) next = JSON.parse(result.stdout);
      } catch {
        // Drop the previous counts immediately when the daemon disappears.
      }
      this.changed(this.activity, next);
      this.activity = next;
    });
  }

  pollCodex() {
    if (!this.deps.codexHome) return;
    return this.run("codex", USAGE_EVERY, async () => {
      const result = await this.deps.exec("sh", ["-c", CODEX_SCRIPT, "sh", this.deps.codexHome], { timeout: 5000 });
      const next = parseCodex(result.stdout);
      this.changed(this.codex, next);
      this.codex = next;
    });
  }

  setUsageError(note) {
    if (note !== this.usageError) this.version++;
    this.usageError = note;
  }

  /** Read back the last usage reading, and wait out its minute before asking again. */
  async restore() {
    this.restored = true;
    const store = this.deps.store;
    if (!store) return;
    try {
      this.saved = await store.read();
      const s = this.saved && JSON.parse(this.saved);
      if (!s?.usage || !Number.isFinite(s.at)) return;
      this.at.usage = Math.max(this.at.usage, s.at);
      if (!this.usage) {
        this.usage = s.usage;
        this.usageAt = s.at;
        this.version++;
      }
    } catch {
      // unreadable: ask Claude as usual
    }
  }

  async save(usage) {
    const store = this.deps.store;
    if (!store) return;
    const text = JSON.stringify({ at: this.usageAt, usage });
    try {
      await store.write(text, this.saved);
      this.saved = text;
    } catch {
      // another copy wrote first: read its text next time
      this.saved = await store.read().catch(() => this.saved);
    }
  }

  async pollUsage() {
    if (!this.deps.usage) return;
    if (!this.restored) await this.restore();
    return this.run("usage", USAGE_EVERY, async () => {
      const r = await this.deps.exec("sh", ["-c", USAGE_SCRIPT], { timeout: 15000 });
      const cut = r.stdout.lastIndexOf("\n");
      const status = Number(r.stdout.slice(cut + 1).trim());
      const next = status === 200 ? parseUsage(r.stdout.slice(0, cut)) : null;
      if (!next) {
        // Keep the last reading; say why it's not fresh.
        this.setUsageError(status === 401 ? "Open Claude Code to refresh its sign-in." : status === 429 ? "Claude is rate limiting usage reads." : status ? `Claude answered ${status}.` : "Couldn't reach Claude, or Claude Code isn't signed in.");
        return;
      }
      this.setUsageError(null);
      this.changed(this.usage, next);
      this.usage = next;
      this.usageAt = this.deps.now();
      await this.save(next);
    });
  }

  pollBattery() {
    return this.run("battery", BATTERY_EVERY, async () => {
      if (!this.deps.sensorsBin) return; // macOS only, like the sensors
      const r = await this.deps.exec("pmset", ["-g", "batt"], { timeout: 5000 });
      if (r.code !== 0) return;
      const next = parseBattery(r.stdout);
      this.changed(this.battery, next);
      this.battery = next;
    });
  }

  /** Local provider inventory: its config files, read only. */
  pollToolkit() {
    const { home, readText } = this.deps;
    if (!home || !readText) return;
    return this.run("toolkit", TOOLKIT_EVERY, async () => {
      const codexRoots = [`${home}/.agents/skills`];
      const cfg = `${home}/.claude`;
      const read = (path) => readText(path).catch(() => null);
      const [settings, installed, claudeJson] = await Promise.all([read(`${cfg}/settings.json`), read(`${cfg}/plugins/installed_plugins.json`), read(`${home}/.claude.json`)]);
      const configured = claudePlugins(settings, installed);
      const plugins = configured.filter(p => p.path && !p.disabled);
      const [extra, found, ...mcpTexts] = await Promise.all([
        this.deps.inventoryPath ? this.deps.exec("sh", ["-c", 'PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"; exec node "$1"', "sh", this.deps.inventoryPath], { timeout: 5000 })
          .then(r => r.code === 0 ? JSON.parse(r.stdout) : null).catch(() => null) : null,
        this.deps.exec("sh", ["-c", SKILLS_SCRIPT, "sh", `${cfg}/skills`, ...codexRoots, ...plugins.map((p) => `${p.path}/skills`)], { timeout: 5000 }),
        ...plugins.map((p) => read(`${p.path}/.mcp.json`)),
      ]);
      const root = found.stdout?.match(/^codex=(.+)/)?.[1];
      if (root) codexRoots.push(root);
      const next = {
        ...extra,
        warnings: extra?.warnings ?? ["Extended inventory unavailable"],
        plugins: [...configured.map(({ name, source, disabled }) => ({ name, source, disabled })), ...(extra?.plugins ?? [])],
        skills: parseSkillPaths(found.code === 0 ? found.stdout : "", { cfg, plugins, codexRoots }).concat(extra?.skills ?? []),
        mcp: parseMcp(claudeJson, plugins.map((p, i) => ({ plugin: p.name, text: mcpTexts[i] })).filter((m) => m.text)).concat(extra?.mcp ?? []),
      };
      this.changed(this.toolkit, next);
      this.toolkit = next;
    });
  }

  pollSessions() {
    const { home } = this.deps;
    if (!home) return;
    return this.run("sessions", SESSIONS_EVERY, async () => {
      let next = null;
      try {
        const r = await this.deps.exec("sh", ["-c", SESSIONS_SCRIPT, "sh", `${home}/.claude/sessions`], { timeout: 5000 });
        if (r.code === 0) {
          const states = r.stdout.split("\n").filter(Boolean);
          next = { total: states.length, busy: states.filter(s => s === "busy").length, idle: states.filter(s => s === "idle").length };
        }
      } finally {
        this.changed(this.sessions, next);
        this.sessions = next;
      }
    });
  }

  pollMemory(interval = MEMORY_EVERY) {
    return this.run("memory", interval, async () => {
      const [vm, sys] = await Promise.all([
        this.deps.exec("vm_stat", [], { timeout: 5000 }),
        this.deps.exec("sysctl", ["-n", "hw.memsize", "kern.memorystatus_level", "kern.memorystatus_vm_pressure_level"], { timeout: 5000 }),
      ]);
      const next = vm.code === 0 && sys.code === 0 ? memoryFrom(vm.stdout, sys.stdout) : null;
      // Bytes move every poll; redraw only when a shown figure does.
      const shown = (m) => m && [memoryParts(m).map((p) => p.value), fmtGb(m.app), fmtGb(m.wired), fmtGb(m.compressed), m.level];
      this.changed(shown(this.memory), shown(next));
      this.memory = next;
    });
  }
}

let shared = null;

/** The one feed for this module instance. */
export function sharedFeed(deps) {
  if (!shared) shared = new Feed(deps);
  else shared.deps = deps;
  return shared;
}
