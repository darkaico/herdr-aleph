import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCodex, codexView } from "../mods/herdr-aleph/codex.js";
import { Feed } from "../mods/herdr-aleph/feed.js";

const at = Date.UTC(2026, 0, 1);
const record = JSON.stringify({
  timestamp: new Date(at), plan_type: "plus",
  primary: { window_minutes: 300, used_percent: 0, resets_at: at / 1000 + 60 },
  secondary: { window_minutes: 10080, used_percent: 90, resets_at: at / 1000 + 120 },
});

test("select newest snapshot and expire each window independently", () => {
  const snapshot = parseCodex([record, "broken", record.replace("2026", "2025")].join("\n"));
  assert.equal(snapshot.at, at);
  assert.equal(codexView(snapshot, at).rows[0].value, "0%");
  const view = codexView(snapshot, at + 60000);
  assert.deepEqual(view.rows.map(r => r.level), ["hot"]);
  assert.equal(view.note, "PLUS · 1m ago");
  assert.deepEqual(codexView(snapshot, at + 120000).rows, []);
  assert.equal(parseCodex(""), null);
});

test("Codex uses a single local read per minute", async () => {
  let calls = 0;
  const feed = new Feed({ now: () => at, codexHome: "/tmp/example", exec: async (cmd, args) => {
    calls++;
    assert.equal(cmd, "sh");
    assert.doesNotMatch(args[1], /curl|https?:|codex exec/);
    return { stdout: record };
  }});
  await Promise.all([feed.pollCodex(), feed.pollCodex()]);
  await feed.pollCodex();
  assert.equal(calls, 1);
  assert.equal(feed.codex.plan, "PLUS");
});
