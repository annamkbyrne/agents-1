// Build-time agents index for the Agent Console (docs/04-agent-console.md, skill claude-code-agents-format).
// Reads .claude/agents/*.md, maps model aliases to API ids, inlines each listed skill's body into the
// system prompt (mirroring Claude Code's skills preload), and writes a JSON file bundled into functions.
// Usage: node build-agents-index.mjs <repoRoot> [outFile]
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { parse } from "yaml";

export const MODEL_MAP = {
  opus: "claude-opus-5-5", inherit: "claude-opus-5-5", sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5", fable: "claude-fable-5-2",
};
const ALLOWED_IDS = new Set(Object.values(MODEL_MAP));

export function splitFrontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error("missing front matter");
  return { meta: parse(m[1]) ?? {}, body: m[2].trim() };
}

export function resolveModel(model) {
  if (!model) return MODEL_MAP.opus;
  if (MODEL_MAP[model]) return MODEL_MAP[model];
  if (ALLOWED_IDS.has(model)) return model;
  throw new Error(`model not allowed: ${model}`);
}

export async function buildAgentsIndex(root) {
  const dir = join(root, ".claude/agents");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".md")).sort();
  const names = new Set();
  const agents = [];
  for (const file of files) {
    const { meta, body } = splitFrontMatter(await readFile(join(dir, file), "utf8"));
    if (!meta.name || !meta.description) throw new Error(`${file}: name and description are required`);
    if (names.has(meta.name)) throw new Error(`duplicate agent name ${meta.name}`);
    names.add(meta.name);
    const skillTexts = [];
    for (const skill of meta.skills ?? []) {
      let text;
      try { text = await readFile(join(root, ".claude/skills", skill, "SKILL.md"), "utf8"); }
      catch { throw new Error(`${meta.name}: skill not found: ${skill}`); }
      skillTexts.push(`<skill name="${skill}">\n${splitFrontMatter(text).body}\n</skill>`);
    }
    agents.push({
      id: meta.name,
      description: meta.description,
      model: resolveModel(meta.model),
      skills: meta.skills ?? [],
      excerpt: body.split("\n").find((l) => l && !l.startsWith("#"))?.slice(0, 200) ?? "",
      system: [body, ...skillTexts].join("\n\n"),
    });
  }
  return agents;
}

/** What GET /api/agents returns: never the system prompt. */
export const publicView = (agents) => agents.map(({ id, description, model, skills, excerpt }) => ({ id, description, model, skills, excerpt }));

if (import.meta.url === `file://${process.argv[1]}`) {
  const [root = ".", out = join(root, "netlify/functions/_generated/agents.json")] = process.argv.slice(2);
  const agents = await buildAgentsIndex(root);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(agents, null, 2));
  console.log(`wrote ${agents.length} agents to ${out}`);
}
