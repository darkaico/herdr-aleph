import { test } from "node:test";
import assert from "node:assert/strict";
import { Wifi } from "../mods/herdr-aleph/wifi.js";

function fixture() {
  const wifi = new Wifi();
  let time = 0;
  const data = { state: "Connected", device: "en8", ssid: "Example", rx: 100, tx: 200 };
  const deps = {
    now: () => time,
    exec: async () => ({ code: 0, stdout: JSON.stringify(data) }),
  };
  return { wifi, deps, data, poll: ms => { time += ms; return wifi.poll(deps); } };
}

test("passive traffic uses elapsed time, resets and expires", async () => {
  const { wifi, data, poll } = fixture();
  await poll(0);
  assert.equal(await poll(1000), false);
  data.rx += 3000000;
  data.tx += 750000;
  await poll(2000);
  assert.deepEqual(wifi.history, [{ time: 3000, down: 8, up: 2 }]);
  for (let i = 0; i < 31; i++) await poll(2000);
  assert.equal(wifi.history.length, 30);
  assert.equal(wifi.history[0].down, 0);
  data.rx = 0;
  await poll(2000);
  assert.deepEqual(wifi.history, []);
  await poll(2000);
  await poll(9000);
  assert.deepEqual(wifi.history, []);
});

test("one explicit test per feed, retained on failure and cleared on network change", async () => {
  const { wifi, data, deps, poll } = fixture();
  await poll(0);
  let calls = 0;
  const speed = { ...deps, exec: async (cmd, args) => {
    calls++;
    assert.equal(cmd, "/usr/bin/networkQuality");
    assert.deepEqual(args, ["-c", "-I", "en8", "-M", "30"]);
    return { code: 0, stdout: '{"dl_throughput":12000000,"ul_throughput":3000000,"base_rtt":17.8}' };
  }};
  await Promise.all([wifi.test(speed), wifi.test(speed)]);
  assert.equal(calls, 1);
  await wifi.test({ ...deps, exec: async () => { throw Error("timeout"); } });
  assert.equal(wifi.failed, true);
  assert.deepEqual(wifi.result, { time: 0, down: 12, up: 3, latency: 18 });
  delete data.ssid;
  await poll(5000);
  assert.equal(wifi.result, null);
  assert.equal(wifi.info.state, "Connected");
  assert.deepEqual(wifi.history, []);
});

test("folded Wi-Fi skips counter-only launches while another placement can still sample", async () => {
  const { wifi, deps, poll } = fixture();
  let time = 0;
  deps.now = () => time;
  assert.ok(await wifi.poll(deps, false));
  time = 2000;
  assert.equal(await wifi.poll(deps, false), false);
  assert.ok(await poll(0));
  time = 5000;
  assert.ok(await wifi.poll(deps, false));
});
