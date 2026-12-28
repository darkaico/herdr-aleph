import { test } from "node:test";
import assert from "node:assert/strict";
import { Feed } from "../mods/herdr-aleph/feed.js";

function fake() {
  const calls = [];
  let clock = 100000;
  const exec = async (cmd, args) => {
    calls.push([cmd, ...args].join(" "));
    if (cmd === "/bin/aleph-sensors") return { code: 0, stdout: '{"cpu":40,"fan":null}', stderr: "" };
    if (cmd === "vm_stat") return { code: 0, stdout: "(page size of 16384 bytes)\nAnonymous pages: 1000.\nPages wired down: 500.\n", stderr: "" };
    if (cmd === "pmset") return { code: 0, stdout: "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t75%; discharging; 1:50 remaining present: true\n", stderr: "" };
    if (cmd === "sysctl") return { code: 0, stdout: "51539607552\n90\n1\n", stderr: "" };
    return { code: 1, stdout: "", stderr: "?" };
  };
  const feed = new Feed({ exec, now: () => clock, sensorsBin: "/bin/aleph-sensors" });
  return { feed, calls, advance: (ms) => (clock += ms) };
}

test("one poll reads the sensors and memory", async () => {
  const { feed, calls } = fake();
  await feed.poll();
  assert.equal(feed.sensors.cpu, 40);
  assert.equal(feed.memory.wired, 500 * 16384);
  assert.equal(feed.memory.pressure, 10);
  assert.equal(feed.battery.pct, 75);
  assert.ok(!calls.some((c) => c.startsWith("ps") || c.startsWith("hc")));
});

test("polls inside their interval cost nothing", async () => {
  const { feed, calls, advance } = fake();
  await feed.poll();
  const n = calls.length;
  advance(1000);
  await feed.poll();
  assert.equal(calls.length, n);
  advance(2500);
  await feed.poll();
  assert.deepEqual(calls.slice(n).sort(), [
    "sysctl -n hw.memsize kern.memorystatus_level kern.memorystatus_vm_pressure_level",
    "vm_stat",
  ]);
});

test("bars refresh memory every 15 seconds without polling Wi-Fi", async () => {
  const { feed, calls, advance } = fake();
  feed.deps.wifi = true;
  await feed.poll({ memory: false });
  assert.deepEqual(calls.map(c => c.split(" ")[0]), ["/bin/aleph-sensors", "vm_stat", "sysctl"]);
  advance(14000);
  await feed.poll({ memory: false });
  assert.equal(calls.filter(c => c === "vm_stat").length, 1);
  advance(1000);
  await feed.poll({ memory: false });
  assert.equal(calls.filter(c => c === "vm_stat").length, 2);
  assert.ok(feed.memory);
  advance(15000);
  feed.deps.exec = async () => { throw Error("offline"); };
  await feed.poll({ memory: false });
  assert.equal(feed.memory, null);
});

test("a failing sensor reader is reported, then cleared when it works", async () => {
  let ok = false;
  let clock = 0;
  const feed = new Feed({
    exec: async () => (ok ? { code: 0, stdout: '{"cpu":1}', stderr: "" } : { code: 1, stdout: "", stderr: "boom" }),
    now: () => clock,
    sensorsBin: "/x",
  });
  clock = 10000;
  await feed.poll({ memory: false });
  assert.equal(feed.error, "boom");
  ok = true;
  clock += 6000;
  await feed.poll({ memory: false });
  assert.equal(feed.error, null);
});

import { USAGE_SCRIPT } from "../mods/herdr-aleph/feed.js";

function usageFeed(answers) {
  const calls = [];
  let clock = 100000;
  const exec = async (cmd, args) => {
    calls.push([cmd, ...args]);
    const a = answers.shift();
    if (a instanceof Error) throw a;
    return { code: 0, stdout: a, stderr: "" };
  };
  const feed = new Feed({ exec, now: () => clock, sensorsBin: null, usage: true });
  return { feed, calls, advance: (ms) => (clock += ms) };
}

const BODY = '{"five_hour":{"utilization":42,"resets_at":"2026-11-27T00:20:00Z"},"seven_day":{"utilization":21,"resets_at":null}}';

test("usage is read once a minute, even by the bars, with the token kept off the command line", async () => {
  const { feed, calls, advance } = usageFeed([`${BODY}\n200`, `${BODY}\n200`]);
  await feed.poll({ memory: false });
  assert.equal(feed.usage.session.pct, 42);
  assert.equal(feed.usageError, null);
  assert.deepEqual(calls, [["sh", "-c", USAGE_SCRIPT]]);
  assert.match(USAGE_SCRIPT, /-H @-/);
  advance(30000);
  await feed.poll({ memory: false });
  assert.equal(calls.length, 1);
  advance(30000);
  await feed.poll({ memory: false });
  assert.equal(calls.length, 2);
});

test("a failed usage read keeps the last reading and says why", async () => {
  const { feed, advance } = usageFeed([`${BODY}\n200`, '{"error":"x"}\n401', new Error("spawn"), `${BODY}\n200`]);
  await feed.poll({ memory: false });
  const lastSuccess = feed.usageAt;
  const v = feed.version;
  advance(60000);
  await feed.poll({ memory: false });
  assert.equal(feed.usage.session.pct, 42);
  assert.equal(feed.usageAt, lastSuccess);
  assert.match(feed.usageError, /refresh its sign-in/);
  assert.ok(feed.version > v);
  advance(60000);
  await feed.poll({ memory: false });
  assert.match(feed.usageError, /reach Claude/);
  advance(60000);
  await feed.poll({ memory: false });
  assert.equal(feed.usageError, null);
});

test("without the usage flag nothing is asked", async () => {
  const { feed, calls } = usageFeed([]);
  feed.deps.usage = false;
  await feed.poll({ memory: false });
  assert.deepEqual(calls, []);
});

test("a saved usage reading shows at once and waits out its minute", async () => {
  let file = JSON.stringify({ at: 90000, usage: { session: { pct: 55, resetsAt: null }, week: { pct: 10, resetsAt: null } } });
  const store = { read: async () => file, write: async (text, expected) => { assert.equal(expected, file); file = text; } };
  const calls = [];
  let clock = 100000;
  const exec = async (cmd, args) => (calls.push([cmd, ...args]), { code: 0, stdout: `${BODY}\n200`, stderr: "" });
  const feed = new Feed({ exec, now: () => clock, sensorsBin: null, usage: true, store });
  await feed.poll({ memory: false });
  assert.equal(feed.usage.session.pct, 55);
  assert.equal(feed.usageAt, 90000);
  assert.equal(calls.length, 0, "saved 10 s ago: no need to ask");
  clock = 150000;
  await feed.poll({ memory: false });
  assert.equal(calls.length, 1);
  assert.equal(feed.usage.session.pct, 42);
  assert.equal(JSON.parse(file).usage.session.pct, 42);
  assert.equal(JSON.parse(file).at, 150000);
});

test("selected metrics only poll their sources and never start a speed test", async () => {
  const feed = new Feed({ wifi: true, sensorsBin: "test" });
  const calls = [];
  for (const name of ["Battery", "Toolkit", "Memory", "Activity", "Sessions", "Codex", "Usage", "Sensors"]) {
    feed["poll" + name] = () => calls.push(name);
  }
  feed.wifi.poll = async () => calls.push("Wi-Fi");
  feed.wifi.test = () => assert.fail("automatic speed test");
  await feed.poll({ metrics: [] });
  assert.deepEqual(calls, []);
  await feed.poll({ memory: false, activity: true, metrics: ["Active agents", "Wi-Fi", "Battery"] });
  assert.deepEqual(calls, ["Wi-Fi", "Activity", "Sessions", "Battery"]);
});
