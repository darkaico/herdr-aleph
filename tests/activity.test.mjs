import { test } from "node:test";
import assert from "node:assert/strict";
import { collectActivity, readActivity } from "../mods/herdr-aleph/activity.mjs";
import { activityText } from "../mods/herdr-aleph/codex.js";
import { Feed } from "../mods/herdr-aleph/feed.js";

test("loaded thread counts paginate, deduplicate and distinguish waits from completion", async () => {
  const counts = await collectActivity(async (method, params) => {
    const id = params.threadId;
    if (method === "thread/loaded/list") return params.cursor
      ? { data: ["run", "done", "idle", "gone", "failed"] }
      : { data: ["approval", "input", "run"], nextCursor: "more" };
    if (method === "thread/read") {
      assert.equal(params.includeTurns, false);
      if (id === "gone") throw Error("unloaded");
      const flags = { approval: ["waitingOnApproval"], input: ["waitingOnUserInput"], run: [] }[id];
      return { thread: { status: flags ? { type: "active", activeFlags: flags } : { type: "idle" } } };
    }
    assert.equal(method, "thread/turns/list");
    assert.equal(params.itemsView, "notLoaded");
    assert.equal(params.limit, 1);
    return { data: id === "idle" ? [] : [{ status: id === "done" ? "completed" : "failed" }] };
  });
  assert.deepEqual(counts, { running: 1, approval: 1, input: 1, completed: 1, failed: 1, idle: 1, unknown: 1 });
  assert.match(activityText(counts), /1 awaiting approval/);
});

test("empty, absent and disconnected servers remain distinct", async () => {
  const empty = await collectActivity(async () => ({ data: [] }));
  assert.equal(activityText(empty), "no loaded threads");
  assert.equal(activityText(null), "activity unavailable");
  await assert.rejects(readActivity("/nonexistent/aleph-test.sock"));
  let now = 100000;
  let calls = 0;
  const feed = new Feed({ now: () => now, activityPath: "/example/activity.mjs", exec: async () => {
    if (++calls === 2) throw Error("timeout");
    return { code: 0, stdout: JSON.stringify({ ...empty, running: 1 }) };
  } });
  await Promise.all([feed.pollActivity(), feed.pollActivity()]);
  assert.equal(activityText(feed.activity), "1 running");
  now += 10000;
  await feed.pollActivity();
  assert.equal(feed.activity, null);
  now += 10000;
  await feed.pollActivity();
  assert.equal(activityText(feed.activity), "1 running");
});

test("Claude counts clear on failure", async () => {
  let now = 100000;
  const feed = new Feed({ now: () => now, home: "/example", exec: async () =>
    ({ code: now === 100000 ? 0 : 1, stdout: "busy\nother\n" }) });
  await feed.pollSessions();
  assert.deepEqual(feed.sessions, { busy: 1, total: 2 });
  now += 11000;
  await feed.pollSessions();
  assert.equal(feed.sessions, null);
});
