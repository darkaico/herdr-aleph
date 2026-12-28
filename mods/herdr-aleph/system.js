// Turning raw readings into what Aleph shows: pure functions, no Herdr imports.

// ---- sensors -------------------------------------------------------------

/** Temperature severity: amber at 85°, red at 97°. */
export function tempLevel(c) {
  if (c == null) return "ok";
  if (c >= 97) return "hot";
  if (c >= 85) return "warm";
  return "ok";
}

export const fmtTemp = (c) => (c == null ? "–" : `${Math.round(c)}°C`);

export function fmtRpm(rpm) {
  if (rpm == null) return "–";
  if (rpm < 1) return "off";
  return rpm >= 1000 ? `${(rpm / 1000).toFixed(1)}k rpm` : `${Math.round(rpm)} rpm`;
}

/** The sensor reader's JSON line, or null if it isn't one. */
export function parseSensors(text) {
  try {
    const s = JSON.parse(String(text).trim());
    return s && typeof s === "object" ? s : null;
  } catch {
    return null;
  }
}

/** The scale a sensor gauge spans: 0° to 100°, so the ring reads as the temperature itself. */
export const GAUGE_MIN = 0;
export const GAUGE_MAX = 100;

/** Where a temperature sits on the gauge, 0–100. */
export const gaugeShare = (c) => Math.min(100, Math.max(0, ((c - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN)) * 100));

/** One gauge per sensor in the Sensors section, in reading order; sensors this Mac lacks are left out. */
export function sensorChips(s) {
  if (!s) return [];
  const temps = [
    ["cpu", "CPU"],
    ["gpu", "GPU"],
    ["battery", "Battery"],
  ];
  return temps
    .filter(([k]) => s[k] != null)
    .map(([k, label]) => ({ id: k, label, value: fmtTemp(s[k]), level: tempLevel(s[k]), share: gaugeShare(s[k]) }));
}

/** The one temperature to show when there's room for one: the hottest compute sensor. */
export function headlineTemp(s) {
  const values = [s?.cpu, s?.gpu, s?.soc].filter((v) => v != null);
  return values.length ? Math.max(...values) : null;
}

// ---- battery charge ------------------------------------------------------

/**
 * `pmset -g batt` → {pct, state, minutes, onAC}, or null on a Mac without a battery.
 * state: "charging" | "discharging" | "charged" | "not charging" | "finishing";
 * minutes: time to full or to empty, null while macOS is still estimating.
 */
export function parseBattery(text) {
  const t = String(text);
  const m = /InternalBattery[^\t]*\t\s*(\d+)%;\s*([^;]+?)\s*(?:;\s*([^\n]*))?$/m.exec(t);
  if (!m) return null;
  const raw = m[2].toLowerCase();
  const rest = (m[3] ?? "").toLowerCase();
  const state = raw.startsWith("charged")
    ? "charged"
    : raw.startsWith("finishing")
      ? "finishing"
      : raw.startsWith("discharging")
        ? "discharging"
        : raw.startsWith("charging")
          ? "charging"
          : "not charging"; // "AC attached; not charging"
  const time = /(\d+):(\d+) remaining/.exec(rest);
  const minutes = time ? Number(time[1]) * 60 + Number(time[2]) : null;
  return {
    pct: Number(m[1]),
    state,
    minutes: state === "charged" || minutes === 0 ? null : minutes,
    onAC: /drawing from 'ac power'/i.test(t) || state !== "discharging",
  };
}

/** Battery severity, only when it's running down: amber at 20%, red at 10%. */
export function batteryLevel(b) {
  if (!b || b.onAC) return "ok";
  if (b.pct <= 10) return "hot";
  if (b.pct <= 20) return "warm";
  return "ok";
}

const fmtMinutes = (mins) => (mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`);

/** "1h 50m left", "charging · 40m to full", "charged", "plugged in". */
export function batteryDetail(b) {
  if (!b) return "";
  switch (b.state) {
    case "discharging":
      return b.minutes != null ? `${fmtMinutes(b.minutes)} left` : "estimating…";
    case "charging":
    case "finishing":
      return b.minutes != null ? `charging · ${fmtMinutes(b.minutes)} to full` : "charging";
    case "charged":
      return "charged";
    default:
      return "plugged in";
  }
}

/** What the Battery section shows, or null when there's no battery. */
export function batteryView(b) {
  if (!b) return null;
  return { value: `${b.pct}%`, detail: batteryDetail(b), level: batteryLevel(b), share: Math.max(0, Math.min(100, b.pct)), charging: b.state === "charging" || b.state === "finishing" };
}

// ---- memory --------------------------------------------------------------

const GB = 1024 ** 3; // Activity Monitor's "GB" is GiB: a 48 GB Mac shows 48.0 GB.

/** `vm_stat` → {pageSize, "Anonymous pages": n, …}. */
export function parseVmStat(text) {
  const out = { pageSize: Number(/page size of (\d+) bytes/.exec(String(text))?.[1] ?? 4096) };
  for (const line of String(text).split("\n")) {
    const m = /^"?([^":]+)"?:\s+(\d+)\.?\s*$/.exec(line);
    if (m) out[m[1].trim()] = Number(m[2]);
  }
  return out;
}

/**
 * Memory the way Activity Monitor splits it, in bytes. `sysctl` is the output of
 * `sysctl -n hw.memsize kern.memorystatus_level kern.memorystatus_vm_pressure_level`:
 * total bytes, the percent the system counts as free, and 1 normal / 2 warning / 4 critical.
 */
export function memoryFrom(vmText, sysctlText) {
  const vm = parseVmStat(vmText);
  const [total, freePct, pressureLevel] = String(sysctlText).trim().split(/\s+/).map(Number);
  if (!total || vm["Anonymous pages"] == null) return null;
  const page = (k) => (vm[k] ?? 0) * vm.pageSize;
  const app = Math.max(0, page("Anonymous pages") - page("Pages purgeable"));
  const wired = page("Pages wired down");
  const compressed = page("Pages occupied by compressor");
  const used = Math.min(total, app + wired + compressed);
  return {
    total,
    used,
    app,
    wired,
    compressed,
    free: total - used,
    pressure: Number.isFinite(freePct) ? 100 - freePct : null,
    level: pressureLevel >= 4 ? "hot" : pressureLevel >= 2 ? "warm" : pressureLevel === 1 ? "ok" : null,
  };
}

export const fmtGb = (bytes) => `${(bytes / GB).toFixed(1)} GB`;

/** The Memory section's two parts, in bar order: what's used and what's still available. */
export function memoryParts(m) {
  if (!m) return [];
  return [
    ["used", "Used"],
    ["free", "Available"],
  ].map(([id, label]) => ({ id, label, value: fmtGb(m[id]), share: (m[id] / m.total) * 100 }));
}

// ---- claude usage --------------------------------------------------------

// The plan limits /usage shows, from api.anthropic.com/api/oauth/usage (undocumented).
const LIMITS = [
  ["session", "five_hour", "Session"],
  ["week", "seven_day", "Week"],
  ["opus", "seven_day_opus", "Opus week"],
  ["sonnet", "seven_day_sonnet", "Sonnet week"],
];

/** The usage endpoint's JSON → {session: {pct, resetsAt}, week, opus?, sonnet?}, or null. */
export function parseUsage(text) {
  let body;
  try {
    body = JSON.parse(String(text));
  } catch {
    return null;
  }
  if (!body || typeof body !== "object") return null;
  const out = {};
  for (const [id, key] of LIMITS) {
    const l = body[key];
    if (!l || typeof l.utilization !== "number") continue;
    const at = Date.parse(l.resets_at);
    out[id] = { pct: l.utilization, resetsAt: Number.isFinite(at) ? at : null };
  }
  return out.session || out.week ? out : null;
}

/** Usage severity: amber at 75%, red at 90%. */
export function usageLevel(pct) {
  if (pct == null) return "ok";
  if (pct >= 90) return "hot";
  if (pct >= 75) return "warm";
  return "ok";
}

export const fmtPct = (pct) => `${Math.round(pct)}%`;

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "resets in 2h 14m" within a day, else "resets Mon 09:00" (local time). */
export function fmtReset(at, now) {
  if (at == null) return "";
  const mins = Math.ceil((at - now) / 60000);
  if (mins <= 0) return "resetting";
  if (mins < 60) return `resets in ${mins}m`;
  if (mins < 24 * 60) return `resets in ${Math.floor(mins / 60)}h ${mins % 60}m`;
  const d = new Date(at);
  const pad = (n) => String(n).padStart(2, "0");
  return `resets ${DAYS[d.getDay()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The Claude section's rows, in order: label, percent, level, bar share, reset text. */
export function usageRows(u, now) {
  if (!u) return [];
  return LIMITS.filter(([id]) => u[id]).map(([id, , label]) => {
    const { pct, resetsAt } = u[id];
    const duration = (id === "session" ? 5 : 168) * 3600000;
    const remaining = resetsAt - now;
    const elapsed = Number.isFinite(resetsAt) && remaining > 0 && remaining <= duration
      ? Math.floor(100 * (duration - remaining) / duration) : null;
    return { id, label, elapsed, value: fmtPct(pct), level: usageLevel(pct), share: Math.max(0, Math.min(100, pct)), reset: fmtReset(resetsAt, now) };
  });
}

// ---- claude toolkit: skills and MCP servers ------------------------------

const json = (text) => {
  try {
    const v = JSON.parse(String(text));
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
};

/** Only enabled installations contribute skill and server paths. */
export function claudePlugins(settingsText, installedText) {
  const on = json(settingsText)?.enabledPlugins ?? {};
  const installed = json(installedText)?.plugins ?? {};
  return Object.entries(on)
    .filter(([, enabled]) => typeof enabled === "boolean")
    .map(([key, enabled]) => {
      const entry = [].concat(installed[key] ?? [])[0];
      const [name, market] = key.split("@");
      const path = typeof entry?.installPath === "string" ? entry.installPath : null;
      return { name, path, disabled: !enabled, source: (market || "Claude") + (path ? " · installed" : " · unverified") };
    });
}

/**
 * `find … -name SKILL.md` output → [{name, source}], sorted by name. `cfg` is Claude's
 * folder (~/.claude): skills/<name> are the user's own, skills/synced/<id>/<name> come
 * from claude.ai, and a plugin's are under its install path.
 */
export function parseSkillPaths(stdout, { cfg, plugins = [], codexRoots = [] }) {
  const seen = new Map();
  for (const line of String(stdout).split("\n")) {
    const path = line.trim();
    if (!path.endsWith("/SKILL.md")) continue;
    // Only the folder's own skills: a SKILL.md deeper inside one (its examples) isn't a skill.
    const under = (dir, depth) => path.startsWith(`${dir}/`) && path.slice(dir.length + 1).split("/").length === depth + 1;
    const name = path.split("/").at(-2);
    const root = codexRoots.find(dir => under(dir, 1) || under(dir + "/.system", 1));
    if (root) {
      seen.set(`${root}:${name}`, { name, provider: "Codex", source: root === codexRoots[0] ? ".agents" : "Codex home" });
      continue;
    }
    let source = null;
    if (under(`${cfg}/skills/synced`, 2)) source = "claude.ai";
    else if (under(`${cfg}/skills`, 1)) source = "user";
    else source = plugins.find((p) => under(`${p.path}/skills`, 1))?.name ?? null;
    if (!source || !name) continue;
    seen.set(`${source}:${name}`, { name, source });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const servers = (o) => (o && typeof o === "object" ? Object.keys(o.mcpServers && typeof o.mcpServers === "object" ? o.mcpServers : o) : []);
const lastPart = (path) => String(path).split("/").filter(Boolean).at(-1) ?? path;

/**
 * ~/.claude.json and each plugin's .mcp.json → [{name, scope, project?}]: scope is
 * "user", "connector" (claude.ai), "plugin" or "project" (only in that folder).
 */
export function parseMcp(claudeJsonText, pluginMcp = []) {
  const c = json(claudeJsonText) ?? {};
  const out = [];
  for (const name of servers({ mcpServers: c.mcpServers ?? {} })) out.push({ name, scope: "user" });
  for (const name of Array.isArray(c.claudeAiMcpEverConnected) ? c.claudeAiMcpEverConnected : []) {
    if (typeof name === "string") out.push({ name: name.replace(/^claude\.ai /, ""), scope: "connector" });
  }
  for (const { plugin, text } of pluginMcp) for (const name of servers(json(text))) out.push({ name, scope: "plugin", plugin });
  for (const [path, p] of Object.entries(c.projects ?? {})) {
    for (const name of servers({ mcpServers: p?.mcpServers ?? {} })) out.push({ name, scope: "project", project: lastPart(path) });
  }
  const seen = new Set();
  return out.filter((m) => {
    const key = `${m.scope}:${m.name}:${m.project ?? ""}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

/** How many of the user's own skills show as chips before a "+N". */
export const SKILL_CHIPS = 8;

const MCP_TIP = { user: "everywhere", connector: "claude.ai connector", plugin: "from a plugin" };

export function toolkitView(t, filter = "All") {
  if (!t) return null;
  const tooltip = [];
  const sections = ["skills", "mcp", "plugins", "agents"].map(key => {
    const names = new Map();
    const disabled = new Set();
    for (const item of t[key] ?? []) {
      const provider = item.provider ?? "Claude";
      if (item.disabled) disabled.add(item.name);
      if (!names.has(item.name)) names.set(item.name, new Map());
      const providers = names.get(item.name);
      if (!providers.has(provider)) providers.set(provider, new Set());
      const source = item.source ?? item.project ?? item.plugin ?? MCP_TIP[item.scope] ?? item.scope;
      providers.get(provider).add(source + (item.disabled ? " · disabled" : ""));
    }
    const items = [];
    for (const [name, providers] of names) {
      const provider = providers.size > 1 ? "Both" : [...providers.keys()][0];
      if (filter !== "All" && filter !== provider && !providers.has(filter)) continue;
      const tip = name + " · " + [...providers].map(([p, sources]) => p + " (" + [...sources].join(", ") + ")").join(", ");
      items.push({ name, provider, tip, disabled: disabled.has(name) });
    }
    items.sort((a,b) => a.provider.localeCompare(b.provider) || a.name.localeCompare(b.name));
    tooltip.push(key + " (" + items.length + ")", ...items.map(i => i.tip));
    return { key, items, total: names.size, limit: SKILL_CHIPS };
  });
  return { sections, filter, tooltip: tooltip.join("\n"), defaults: t.defaults?.join(" · "), warnings: t.warnings ?? [] };
}

export function readingAge(at, now) {
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  return minutes < 1 ? "just now" : minutes < 60 ? minutes + "m ago" : minutes < 1440 ? Math.floor(minutes / 60) + "h ago" : Math.floor(minutes / 1440) + "d ago";
}
