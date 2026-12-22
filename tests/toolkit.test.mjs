import { test } from "node:test";
import assert from "node:assert/strict";
import { textOf } from "gpui-kit";
import { state } from "herdr";
import { claudePlugins, parseSkillPaths, parseMcp, toolkitView, SKILL_CHIPS } from "../mods/herdr-aleph/system.js";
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
  const plugins = claudePlugins(SETTINGS, INSTALLED);
  assert.equal(plugins[0].path, SP);
  assert.equal(plugins[1].disabled, true);
  assert.equal(plugins[2].path, null);
  assert.deepEqual(claudePlugins("nope", null), []);
});

test("skills are sorted by where they come from: yours, claude.ai, a plugin", () => {
  const skills = parseSkillPaths(FOUND, { cfg: CFG, plugins: claudePlugins(SETTINGS, INSTALLED).filter(p => p.path && !p.disabled) });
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

test("the view retains origins and sets the chip limit", () => {
  const skills = [
    ...Array.from({ length: SKILL_CHIPS + 2 }, (_, i) => ({ name: `s${i}`, source: "user" })),
    { name: "a", source: "superpowers" },
    { name: "b", source: "superpowers" },
    { name: "c", source: "frontend-design" },
  ];
  const v = toolkitView({ skills, mcp: [{ name: "blender", scope: "project", project: "site" }] });
  assert.equal(v.sections[0].items.length, SKILL_CHIPS + 5);
  assert.equal(v.sections[0].limit, SKILL_CHIPS);
  assert.match(v.tooltip, /superpowers/);
  assert.match(v.sections[1].items[0].tip, /blender.*site/);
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
  v.feed.toolkit = { skills: parseSkillPaths(FOUND, { cfg: CFG, plugins: claudePlugins(SETTINGS, INSTALLED).filter(p => p.path && !p.disabled) }), mcp: parseMcp(CLAUDE_JSON) };
  return v;
}

for (const placement of [{ overlay: "o1" }, { spot: "left" }]) {
  test("one click opens, switches or folds Toolkit in " + (placement.spot || "dialog"), () => {
    const v = view(placement);
    const render = () => textOf(v.render());
    assert.match(render(), /▸ SKILLS 7.*▸ MCP 4/s);
    assert.doesNotMatch(render(), /PLUGINS 0|AGENTS 0|Gmail|brand|Both/);
    v.ui().act.category("skills");
    assert.match(render(), /▾ SKILLS 7.*▸ MCP 4.*brand/s);
    assert.equal(render().match(/SKILLS 7/g).length, 1);
    v.ui().act.category("mcp");
    assert.match(render(), /▸ SKILLS 7.*▾ MCP 4.*Gmail/s);
    assert.doesNotMatch(render(), /brand/);
    v.ui().act.filter("Both");
    assert.match(render(), /▾ MCP 4.*No matches/s);
    v.ui().act.category("mcp");
    assert.doesNotMatch(render(), /Gmail|brand|Both|No matches/);
  });
}

test("shared names count once and retain their origins", () => {
  const skills = parseSkillPaths(["/a/x", "/c/x", "/c/y", "/d/skills/y", "/d/skills/z"].map(p => p + "/SKILL.md").join("\n"),
    { cfg: "/d", codexRoots: ["/a", "/c"] });
  const result = toolkitView({ skills });
  assert.deepEqual(result.sections[0].items.map(i => i.provider + " · " + i.name), ["Both · y", "Claude · z", "Codex · x"]);
  assert.match(result.tooltip, /\.agents, Codex home/);
});

test("filters include shared names and sections expand independently", () => {
  const v = view({ spot: "left" });
  v.feed.toolkit.skills = Array.from({ length: 10 }, (_, i) => ({ name: "skill" + i, source: "user" }));
  v.feed.toolkit.skills.push({ name: "skill0", provider: "Codex", source: ".agents" });
  v.ui().act.category("skills");
  assert.match(textOf(v.render()), /\+2 more/);
  v.ui().act.section("skills-more", true);
  assert.match(textOf(v.render()), /skill9/);
  for (const filter of ["Both", "Codex"]) {
    v.ui().act.filter(filter);
    assert.match(textOf(v.render()), /SKILLS 10\D.*skill0/s);
    assert.doesNotMatch(textOf(v.render()), /skill9|Gmail/);
  }
  v.ui().act.category("skills");
  assert.doesNotMatch(textOf(v.render()), /skill0/);
});

test("extended reader failure keeps Claude inventory", async () => {
  const { feed } = toolkitFeed();
  feed.deps.inventoryPath = "/missing";
  await feed.pollToolkit();
  assert.equal(feed.toolkit.mcp.length, 4);
  assert.match(feed.toolkit.warnings.join(), /unavailable/);
});
