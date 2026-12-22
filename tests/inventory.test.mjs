import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { inventory } from "../mods/herdr-aleph/inventory.mjs";

test("local inventory limits output to metadata and handles partial installations", t => {
  const home = mkdtempSync(join(tmpdir(), "aleph-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, "custom");
  function put(path, text) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  assert.equal(inventory(home).warnings.length, 2);
  put(join(home, ".claude/agents/editor.md"), "PRIVATE");
  put(join(root, "agents/check.toml"), 'name="check"\ndeveloper_instructions="PRIVATE"');
  const config = join(root, "config.toml");
  put(config, "[bad");
  assert.equal(inventory(home, root).warnings.length, 1);
  put(config, `model="example"
model_reasoning_effort="high"
[mcp_servers.docs]
command="PRIVATE"
enabled=false
[mcp_servers.docs.env]
TOKEN="PRIVATE"
[plugins."design@local"]
enabled=true
[plugins."missing@local"]
enabled=false`);
  const dir = join(root, "plugins/cache/local/design/1");
  put(join(dir, ".codex-plugin/plugin.json"), '{"name":"design"}');
  put(join(dir, "skills/draw/SKILL.md"), "PRIVATE");
  const result = inventory(home, root);
  assert.deepEqual(result.defaults, ["example", "high"]);
  assert.deepEqual(result.agents.map(a => a.name), ["check", "editor"]);
  assert.equal(result.skills[0].name, "draw");
  assert.equal(result.plugins[1].disabled, true);
  assert.match(result.plugins[1].source, /unverified/);
  assert.equal(result.mcp[0].disabled, true);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|TOKEN/);
});
