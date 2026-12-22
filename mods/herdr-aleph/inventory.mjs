import { realpathSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "smol-toml";

function files(dir) {
  try { return readdirSync(dir).sort(); } catch { return []; }
}

function read(path, decode) {
  try { return decode(readFileSync(path, "utf8")); } catch { return null; }
}

export function inventory(home, root = join(home, ".codex")) {
  const config = read(join(root, "config.toml"), parse);
  const result = { skills: [], plugins: [], agents: [], mcp: [], defaults: [], warnings: [] };
  if (!config) result.warnings.push("Codex config unavailable");
  if (!existsSync(join(home, ".claude")) && !existsSync(join(home, ".claude.json"))) result.warnings.push("Claude unavailable");
  for (const value of [config?.model, config?.model_reasoning_effort]) {
    if (typeof value === "string") result.defaults.push(value);
  }
  for (const [name, server] of Object.entries(config?.mcp_servers ?? {})) {
    if (server && typeof server === "object")
      result.mcp.push({ provider: "Codex", name, source: "config.toml", disabled: server.enabled === false });
  }
  for (const [key, plugin] of Object.entries(config?.plugins ?? {})) {
    const [name, market] = key.split("@");
    if (![name, market].every(part => part && /^[\w.-]+$/.test(part) && !part.startsWith("."))) continue;
    const base = join(root, "plugins/cache", market, name);
    const dir = files(base).sort((a,b) => b.localeCompare(a, "en", { numeric: true }))
      .map(version => join(base, version))
      .find(path => read(join(path, ".codex-plugin/plugin.json"), JSON.parse)?.name === name);
    const disabled = plugin?.enabled === false;
    result.plugins.push({ provider: "Codex", name, source: market + (dir ? " · installed" : " · unverified"), disabled });
    if (!dir || disabled) continue;
    for (const skill of files(join(dir, "skills"))) {
      if (existsSync(join(dir, "skills", skill, "SKILL.md")))
        result.skills.push({ provider: "Codex", name: skill, source: name });
    }
  }
  for (const [name, agent] of Object.entries(config?.agents ?? {})) {
    if (agent && typeof agent === "object" && !Array.isArray(agent))
      result.agents.push({ provider: "Codex", name, source: "config.toml" });
  }
  const agents = join(root, "agents");
  for (const file of files(agents).filter(f => f.endsWith(".toml"))) {
    const name = read(join(agents, file), parse)?.name;
    if (typeof name === "string" && name) result.agents.push({ provider: "Codex", name, source: "agents" });
  }
  for (const file of files(join(home, ".claude/agents")).filter(f => f.endsWith(".md")))
    result.agents.push({ provider: "Claude", name: file.slice(0,-3), source: "agents" });
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href)
  console.log(JSON.stringify(inventory(process.env.HOME, process.env.CODEX_HOME || undefined)));
