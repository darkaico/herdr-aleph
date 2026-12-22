import { usageRows } from "./system.js";

// Resumed sessions can live in older folders. Only return quota metadata.
export const CODEX_SCRIPT = `
root="$CODEX_HOME"
[ -n "$root" ] || root="$1/.codex"
[ -d "$root/sessions" ] || exit 0
find "$root/sessions" -type f -name 'rollout-*.jsonl' -exec stat -f '%m %N' {} + |
sort -rn | head -6 | cut -d ' ' -f 2- |
while IFS= read -r file; do
  tail -c 1048576 "$file" | grep -F '"token_count"' | jq -Rc '
    fromjson? | select(.type=="event_msg" and .payload.type=="token_count")
    | .timestamp as $timestamp | .payload.rate_limits
    | select(. != null and (.limit_id // "codex") == "codex")
    | {timestamp:$timestamp, plan_type, primary, secondary}' | tail -1
done
`;

export function parseCodex(text) {
  let latest = null;
  for (const line of text.trim().split("\n")) {
    let record;
    try { record = JSON.parse(line); } catch { continue; }
    const at = Date.parse(record?.timestamp);
    if (!Number.isFinite(at) || (latest && latest.at >= at)) continue;
    const limits = {};
    for (const w of [record.primary, record.secondary]) {
      const id = w?.window_minutes === 300 ? "session" : w?.window_minutes === 10080 ? "week" : null;
      if (!id || !Number.isFinite(w.used_percent) || w.used_percent < 0 || !Number.isFinite(w.resets_at)) continue;
      limits[id] = { pct: w.used_percent, resetsAt: w.resets_at * 1000 };
    }
    const plan = typeof record.plan_type === "string" ? record.plan_type.toUpperCase() : "";
    if (limits.session || limits.week) latest = { at, plan, limits };
  }
  return latest;
}

export function codexView(snapshot, now) {
  if (!snapshot) return { rows: [], note: "No local usage" };
  const { at, plan, limits } = snapshot;
  const rows = usageRows(limits, now).filter(r => limits[r.id].resetsAt > now);
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  const age = minutes < 1 ? "just now" : minutes < 60 ? minutes + "m ago" : minutes < 1440 ? Math.floor(minutes / 60) + "h ago" : Math.floor(minutes / 1440) + "d ago";
  return { rows, note: [plan, rows.length ? age : "Snapshot expired"].filter(Boolean).join(" · ") };
}

export function activityText(counts) {
  const labels = {
    approval: "awaiting approval", input: "awaiting input", running: "running",
    failed: "failed", completed: "last turn completed", idle: "idle", unknown: "unknown",
  };
  if (!counts || Object.keys(labels).some(k => !Number.isSafeInteger(counts[k]) || counts[k] < 0))
    return "activity unavailable";
  return Object.keys(labels).filter(k => counts[k]).map(k => `${counts[k]} ${labels[k]}`).join(" · ") || "no loaded threads";
}
