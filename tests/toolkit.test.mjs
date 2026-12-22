import { test } from "node:test";
import assert from "node:assert/strict";
import { textOf } from "gpui-kit";
import { state } from "herdr";
import { enabledPlugins, parseSkillPaths, parseMcp, toolkitView, SKILL_CHIPS } from "../mods/herdr-aleph/system.js";
import { Feed } from "../mods/herdr-aleph/feed.js";
import Aleph from "../mods/herdr-aleph/main.js";
import { mainLayout } from "./fixtures-layout.mjs";

const CFG = "/Users/u/.claude";
const SP = "/Users/u/.claude/plugins/cache/dir/superpowers/7.0.2";
const SETTINGS = JSON.stringify({ enabledPlugins: { "superpowers@dir": true, "ralph-loop@official": false, "ghost@dir": true } });
const INSTALLED = JSON.stringify({
  plugins: {
    "superpowers@dir": [{ scope: "user", installPath: SP }],
    "ralph-loop@official": [{ scope: "user", installPath: "/x/ralph" }],
  },
});
const CLAUDE_JSON = JSON.stringify({
  mcpServers: { github: { command: "gh-mcp" } },
  claudeAiMcpEverConnected: ["claude.ai Gmail", "claude.ai Google Drive"],
  projects: { "/Users/u/Workspace/site": { mcpServers: { blender: {} } }, "/Users/u/other": { mcpServers: {} } },
});
const FOUND = [
  `${CFG}/skills/brand/SKILL.md`,
  `${CFG}/skills/ui-styling/SKILL.md`,
  `${CFG}/skills/brand/references/deep/SKILL.md`,
  `${CFG}/skills/synced/abc/docs/SKILL.md`,
  `${CFG}/skills/synced/abc/pdf/SKILL.md`,
  `${SP}/skills/brainstorming/SKILL.md`,
  `${SP}/skills/writing-plans/SKILL.md`,
  `${SP}/skills/tdd/SKILL.md`,
  `${SP}/skills/tdd/examples/SKILL.md`,
  `${CFG}/skills/synced/abc/docs/nested/SKILL.md`,
  "/elsewhere/odd/SKILL.md",
  "",
].join("\n");

test("only enabled, installed plugins count", () => {
  assert.deepEqual(enabledPlugins(SETTINGS, INSTALLED), [{ name: "superpowers", path: SP }]);
  assert.deepEqual(enabledPlugins("nope", null), []);
});

test("skills are sorted by where they come from: yours, claude.ai, a plugin", () => {
  const skills = parseSkillPaths(FOUND, { cfg: CFG, plugins: enabledPlugins(SETTINGS, INSTALLED) });
  assert.deepEqual(
    skills.map((s) => `${s.source}:${s.name}`),
    ["superpowers:brainstorming", "user:brand", "claude.ai:docs", "claude.ai:pdf", "superpowers:tdd", "user:ui-styling", "superpowers:writing-plans"],
  );
});

test("MCP servers: user, claude.ai connectors, plugins, and project ones tagged with the project", () => {
  const mcp = parseMcp(CLAUDE_JSON, [{ plugin: "superpowers", text: '{"mcpServers":{"memory":{}}}' }]);
  assert.deepEqual(mcp, [
    { name: "github", scope: "user" },
    { name: "Gmail", scope: "connector" },
    { name: "Google Drive", scope: "connector" },
    { name: "memory", scope: "plugin", plugin: "superpowers" },
    { name: "blender", scope: "project", project: "site" },
  ]);
  assert.deepEqual(parseMcp("{broken", []), []);
});

test("the view groups other sources and caps the user's chips", () => {
  const skills = [
    ...Array.from({ length: SKILL_CHIPS + 2 }, (_, i) => ({ name: `s${i}`, source: "user" })),
    { name: "a", source: "superpowers" },
    { name: "b", source: "superpowers" },
    { name: "c", source: "frontend-design" },
  ];
  const v = toolkitView({ skills, mcp: [{ name: "blender", scope: "project", project: "site" }] });
  assert.equal(v.skillCount, SKILL_CHIPS + 5);
  assert.equal(v.mine.length, SKILL_CHIPS);
  assert.equal(v.more.length, 5);
  assert.deepEqual(v.groups, ["superpowers ×2", "frontend-design"]);
  assert.deepEqual(v.mcp, [{ name: "blender", dim: true, project: "site", tip: "only in site" }]);
  assert.equal(toolkitView(null), null);
});

function toolkitFeed() {
  const calls = [];
  let clock = 100000;
  const files = { [`${CFG}/settings.json`]: SETTINGS, [`${CFG}/plugins/installed_plugins.json`]: INSTALLED, "/Users/u/.claude.json": CLAUDE_JSON };
  const exec = async (cmd, args) => {
    calls.push([cmd, ...args]);
    return cmd === "sh" && args[0] === "-c" && args.includes(`${SP}/skills`) ? { code: 0, stdout: FOUND, stderr: "" } : { code: 1, stdout: "", stderr: "" };
  };
  const feed = new Feed({ exec, now: () => clock, sensorsBin: null, home: "/Users/u", readText: async (p) => files[p] ?? null });
  return { feed, calls, advance: (ms) => (clock += ms) };
}

test("the feed reads the toolkit once a minute, and bumps only on change", async () => {
  const { feed, calls, advance } = toolkitFeed();
  await feed.poll();
  assert.equal(feed.toolkit.skills.length, 7);
  assert.equal(feed.toolkit.mcp.length, 4); // no plugin .mcp.json here
  const v = feed.version;
  const reads = () => calls.filter(([cmd, ...args]) => cmd === "sh" && args.includes(`${SP}/skills`)).length;
  advance(30000);
  await feed.poll();
  assert.equal(reads(), 1);
  advance(31000);
  await feed.poll();
  assert.equal(reads(), 2);
  assert.equal(feed.version, v);
});

test("bars don't read the toolkit", async () => {
  const { feed, calls } = toolkitFeed();
  await feed.poll({ memory: false });
  assert.equal(calls.filter(([cmd]) => cmd === "sh").length, 0);
});

function view(p) {
  state.props = p;
  state.layout = mainLayout();
  state.shared = { layout: "my-main" };
  const v = new Aleph();
  v.init({}, { timer: { every() {} }, notify() {}, spawn() {} });
  v.feed.toolkit = { skills: parseSkillPaths(FOUND, { cfg: CFG, plugins: enabledPlugins(SETTINGS, INSTALLED) }), mcp: parseMcp(CLAUDE_JSON) };
  return v;
}

test("the dialog names the skills and servers; the sidebar shows only the counts", () => {
  const dialog = textOf(view({ overlay: "o1" }).render());
  assert.match(dialog, /SKILLS 7/);
  assert.match(dialog, /MCP 4/);
  assert.match(dialog, /brand/);
  assert.match(dialog, /superpowers ×3 · claude\.ai ×2/);
  assert.match(dialog, /Gmail/);
  assert.match(dialog, /blender/);
});

test("in the sidebar the counts fold the names away, and it remembers", () => {
  const v = view({ spot: "left" });
  const open = textOf(v.render());
  assert.match(open, /▾/);
  assert.match(open, /SKILLS 7/);
  assert.match(open, /Gmail/);
  assert.match(open, /blender · site/);
  v.ui().act.toggleToolkit();
  assert.equal(state.shared["herdr-aleph.toolkit-open"], false);
  const closed = textOf(v.render());
  assert.match(closed, /▸/);
  assert.match(closed, /SKILLS 7/);
  assert.doesNotMatch(closed, /Gmail|brand/);
  v.ui().act.toggleToolkit();
  assert.match(textOf(v.render()), /Gmail/);
});

test("shared names count once and retain their origins", () => {
  const skills = parseSkillPaths(["/a/x", "/c/x", "/c/y", "/d/skills/y", "/d/skills/z"].map(p => p + "/SKILL.md").join("\n"),
    { cfg: "/d", codexRoots: ["/a", "/c"] });
  const result = toolkitView({ skills });
  assert.deepEqual(result.mine, ["Codex · x", "Both · y", "Claude · z"]);
  assert.match(result.tooltip, /\.agents, Codex home/);
});
