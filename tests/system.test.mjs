import { test } from "node:test";
import assert from "node:assert/strict";
import { sensorChips, headlineTemp, fmtRpm, tempLevel, parseSensors } from "../mods/herdr-aleph/system.js";

test("sensor chips follow the reader's JSON and leave out what's missing", () => {
  const s = parseSensors('{"cpu":37.4,"cpu_avg":36.6,"gpu":null,"soc":37,"ssd":34,"battery":33.2,"fan":{"rpm":0,"fraction":0}}\n');
  assert.deepEqual(
    sensorChips(s).map((c) => `${c.label} ${c.value}`),
    ["CPU 37°C", "Battery 33°C"],
  );
  assert.equal(headlineTemp(s), 37.4);
  assert.equal(sensorChips({ cpu: -5 })[0].share, 0);
  assert.equal(sensorChips({ cpu: 62.5 })[0].share, 62.5);
  assert.equal(sensorChips({ cpu: 120 })[0].share, 100);
  assert.deepEqual(sensorChips(null), []);
  assert.equal(parseSensors("not json"), null);
});

test("temperatures turn amber at 85° and red at 97°; fans read in rpm", () => {
  assert.equal(tempLevel(60), "ok");
  assert.equal(tempLevel(85), "warm");
  assert.equal(tempLevel(97), "hot");
  assert.equal(fmtRpm(0), "off");
  assert.equal(fmtRpm(2480), "2.5k rpm");
  assert.equal(fmtRpm(800), "800 rpm");
});

test("memory reads like Activity Monitor and shows as used and available", async () => {
  const { memoryFrom, memoryParts, fmtGb } = await import("../mods/herdr-aleph/system.js");
  const VM = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                   424911.
Pages wired down:                             194871.
Pages purgeable:                               31679.
"Translation faults":                      152260218.
Anonymous pages:                             1375258.
Pages occupied by compressor:                  85009.
`;
  const m = memoryFrom(VM, "51539607552\n90\n1\n");
  assert.equal(fmtGb(m.total), "48.0 GB");
  assert.equal(m.app, (1375258 - 31679) * 16384);
  assert.equal(m.used + m.free, m.total);
  assert.equal(m.pressure, 10);
  assert.equal(m.level, "ok");
  assert.deepEqual(memoryParts(m).map((p) => `${p.label} ${p.value}`), ["Used 24.8 GB", "Available 23.2 GB"]);
  assert.equal(Math.round(memoryParts(m).reduce((n, p) => n + p.share, 0)), 100);
  assert.equal(memoryFrom(VM, "51539607552 10 4").level, "hot");
  assert.equal(memoryFrom("garbage", "1 2 3"), null);
});

// ---- claude usage

import { parseUsage, usageRows, fmtReset, usageLevel } from "../mods/herdr-aleph/system.js";

const USAGE = JSON.stringify({
  five_hour: { utilization: 55.0, resets_at: "2026-11-27T00:20:00.277732+00:00" },
  seven_day: { utilization: 21.0, resets_at: "2026-12-02T19:00:00.277759+00:00" },
  seven_day_opus: null,
  seven_day_sonnet: null,
  limits: [],
});

test("usage keeps the limits that are there", () => {
  const u = parseUsage(USAGE);
  assert.deepEqual(Object.keys(u), ["session", "week"]);
  assert.equal(u.session.pct, 55);
  assert.equal(u.session.resetsAt, Date.parse("2026-11-27T00:20:00.277Z"));
  assert.equal(parseUsage('{"seven_day":{"utilization":3,"resets_at":null}}').week.resetsAt, null);
  assert.equal(parseUsage("not json"), null);
  assert.equal(parseUsage('{"error":"nope"}'), null);
  assert.equal(parseUsage("null"), null);
});

test("resets read as a countdown within a day, else a day and time", () => {
  const now = Date.parse("2026-11-26T20:13:00Z");
  assert.equal(fmtReset(now + 7 * 60000, now), "resets in 7m");
  assert.equal(fmtReset(now + (4 * 60 + 7) * 60000, now), "resets in 4h 7m");
  assert.equal(fmtReset(now - 1000, now), "resetting");
  assert.equal(fmtReset(null, now), "");
  assert.match(fmtReset(Date.parse("2026-12-02T19:00:00Z"), now), /^resets Wed \d\d:00$/);
});

test("usage rows: percent, level and bar share", () => {
  const rows = usageRows({ session: { pct: 92.4, resetsAt: null }, week: { pct: 120, resetsAt: null } }, 0);
  assert.deepEqual(rows.map((r) => [r.label, r.value, r.level, r.share]), [
    ["Session", "92%", "hot", 92.4],
    ["Week", "120%", "hot", 100],
  ]);
  assert.equal(usageLevel(75), "warm");
  assert.equal(usageLevel(74.9), "ok");
  assert.deepEqual(usageRows(null, 0), []);
});

// ---- battery charge

import { parseBattery, batteryView, batteryLevel } from "../mods/herdr-aleph/system.js";

const pmset = (first, line) => `Now drawing from '${first}'\n -InternalBattery-0 (id=5898339)\t${line} present: true\n`;

test("battery charge reads from pmset, with time left or to full", () => {
  const b = parseBattery(pmset("Battery Power", "75%; discharging; 1:50 remaining"));
  assert.deepEqual(b, { pct: 75, state: "discharging", minutes: 110, onAC: false });
  assert.deepEqual(batteryView(b), { value: "75%", detail: "1h 50m left", level: "ok", share: 75, charging: false });
  assert.equal(batteryView(parseBattery(pmset("AC Power", "62%; charging; 0:40 remaining"))).detail, "charging · 40m to full");
  assert.equal(batteryView(parseBattery(pmset("AC Power", "100%; charged; 0:00 remaining"))).detail, "charged");
  assert.equal(batteryView(parseBattery(pmset("AC Power", "80%; AC attached; not charging"))).detail, "plugged in");
  assert.equal(batteryView(parseBattery(pmset("Battery Power", "50%; discharging; (no estimate)"))).detail, "estimating…");
  assert.equal(parseBattery("Now drawing from 'AC Power'\n"), null); // a Mac without a battery
});

test("battery turns amber at 20% and red at 10%, only when running down", () => {
  assert.equal(batteryLevel({ pct: 20, onAC: false }), "warm");
  assert.equal(batteryLevel({ pct: 9, onAC: false }), "hot");
  assert.equal(batteryLevel({ pct: 9, onAC: true }), "ok");
  assert.equal(batteryLevel({ pct: 21, onAC: false }), "ok");
});

test("quota pace needs a future reset within the known window", () => {
  const hour = 3600000;
  const now = 100000;
  const elapsed = (id, hours) => usageRows({ [id]: { pct: 72, resetsAt: now + hours * hour } }, now)[0].elapsed;
  assert.equal(elapsed("session", 2.5), 50);
  assert.equal(elapsed("week", 84), 50);
  assert.equal(elapsed("opus", 168), 0);
  assert.equal(elapsed("session", 6), null);
  assert.equal(elapsed("week", 0), null);
  assert.equal(elapsed("session", -1), null);
  assert.equal(usageRows({ session: { pct: 72, resetsAt: null } }, now)[0].elapsed, null);
});
