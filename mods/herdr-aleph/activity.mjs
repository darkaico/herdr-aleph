// Run in Node, outside Herdr's JS runtime. Keep thread IDs and conversation content inside the helper.
import WebSocket from "ws";
import { homedir } from "node:os";
import { join } from "node:path";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const home = process.env.CODEX_HOME || join(homedir(), ".codex");

export async function collectActivity(call) {
  const counts = { running: 0, approval: 0, input: 0, completed: 0, idle: 0, failed: 0, unknown: 0 };
  const ids = new Set();
  let cursor;
  do {
    const page = await call("thread/loaded/list", { cursor, limit: 100 });
    for (const id of page.data) ids.add(id);
    cursor = page.nextCursor;
    if (ids.size > 200) throw Error("Too many loaded threads");
  } while (cursor);

  async function state(threadId) {
    const { thread } = await call("thread/read", { threadId, includeTurns: false });
    return classify(threadId, thread);
  }

  async function classify(threadId, thread) {
    const status = thread.status;
    if (status.type === "active") {
      const flags = status.activeFlags ?? [];
      if (flags.includes("waitingOnApproval")) return "approval";
      if (flags.includes("waitingOnUserInput")) return "input";
      return flags.length ? "unknown" : "running";
    }
    if (status.type === "systemError") return "failed";
    if (status.type !== "idle") return "unknown";
    // Idle alone says nothing about whether the latest turn succeeded.
    const page = await call("thread/turns/list", { threadId, limit: 1, sortDirection: "desc", itemsView: "notLoaded" });
    const last = page.data[0]?.status;
    if (last === "completed" || last === "failed") return last;
    return last === "inProgress" ? "unknown" : "idle";
  }
  const queue = [...ids];
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length) counts[await state(queue.pop()).catch(() => "unknown")]++;
  }));
  return counts;
}

export function readActivity(path = join(home, "app-server-control/app-server-control.sock")) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket("ws+unix:" + path + ":/", { perMessageDeflate: false });
    const pending = new Map();
    const timeout = setTimeout(() => socket.terminate(), 3500);
    let id = 0;
    const send = msg => socket.send(JSON.stringify(msg));
    const call = (method, params) => new Promise((ok, fail) => {
      pending.set(++id, { ok, fail });
      send({ method, params, id });
    });
    socket.on("error", reject);
    socket.on("close", () => {
      clearTimeout(timeout);
      const error = Error("Codex disconnected");
      reject(error);
      for (const request of pending.values()) request.fail(error);
    });
    socket.on("message", data => {
      let msg;
      try { msg = JSON.parse(data); } catch { return socket.terminate(); }
      const request = pending.get(msg.id);
      if (!request || msg.method) return;
      pending.delete(msg.id);
      if (msg.error) request.fail(Error("Codex request failed"));
      else request.ok(msg.result);
    });
    socket.once("open", async () => {
      try {
        await call("initialize", { clientInfo: { name: "aleph", title: "Aleph", version: "0.0.1" } });
        send({ method: "initialized" });
        resolve(await collectActivity(call));
      } catch (error) {
        reject(error);
      } finally {
        socket.terminate();
      }
    });
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await readActivity().catch(() => null)));
}
