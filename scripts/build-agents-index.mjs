// Build-time agents index for the Agent Console (docs/04-agent-console.md, skill claude-code-agents-format).
// Reads .claude/agents/*.md, maps model aliases to API ids, inlines each listed skill's body into the
// system prompt (mirroring Claude Code's skills preload), and writes a JSON file bundled into functions.
// Usage: node scripts/build-agents-index.mjs <repoRoot> [outFile]
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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

/** Allow-list: alias or exact id. Unknown values throw so a typo fails the build, not production. */
export function resolveModel(model) {
  if (!model) return MODEL_MAP.opus;
  if (Object.hasOwn(MODEL_MAP, model)) return MODEL_MAP[model];
  if (ALLOWED_IDS.has(model)) return model;
  throw new Error(`model not allowed: ${model}`);
}

/**
 * Reads "## Your name and personality" -> "Your name is **X**. <personality>".
 * The trailing "Introduce yourself as ..." sentence is instruction, not personality, so it is dropped.
 */
export function parsePersona(body) {
  const section = /^## Your name and personality\s*\n+([\s\S]*?)(?=\n## |\s*$)/m.exec(body);
  if (!section) return { name: "", personality: "" };
  const para = section[1].trim().split(/\n\s*\n/)[0].replace(/\s+/g, " ");
  const m = /^Your name is \*\*([^*]+)\*\*\.?\s*(.*)$/.exec(para);
  if (!m) return { name: "", personality: "" };
  const personality = m[2].replace(/\s*Introduce yourself as\b.*$/, "").trim();
  return { name: m[1].trim(), personality };
}

export async function buildAgentsIndex(root) {
  const dir = join(root, ".claude/agents");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".md")).sort();
  const ids = new Set();
  const agents = [];
  for (const file of files) {
    const { meta, body } = splitFrontMatter(await readFile(join(dir, file), "utf8"));
    if (!meta.name || !meta.description) throw new Error(`${file}: name and description are required`);
    if (ids.has(meta.name)) throw new Error(`duplicate agent name ${meta.name}`);
    ids.add(meta.name);
    const skills = Array.isArray(meta.skills) ? meta.skills : [];
    const skillTexts = [];
    for (const skill of skills) {
      if (!/^[a-z0-9-]+$/.test(skill)) throw new Error(`${meta.name}: invalid skill name: ${skill}`);
      let text;
      try { text = await readFile(join(root, ".claude/skills", skill, "SKILL.md"), "utf8"); }
      catch { throw new Error(`${meta.name}: skill not found: ${skill}`); }
      skillTexts.push(`<skill name="${skill}">\n${splitFrontMatter(text).body}\n</skill>`);
    }
    const { name, personality } = parsePersona(body);
    agents.push({
      id: meta.name,
      name,
      personality,
      description: meta.description,
      model: resolveModel(meta.model),
      skills,
      excerpt: body.split("\n").find((l) => l.trim() && !l.startsWith("#"))?.slice(0, 200) ?? "",
      system: [body, ...skillTexts].join("\n\n"),
    });
  }
  return agents;
}

/** What GET /api/agents returns: never the system prompt. */
export const publicView = (agents) =>
  agents.map(({ id, name, personality, description, model, skills, excerpt }) => ({ id, name, personality, description, model, skills, excerpt }));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [root = ".", out = join(root, "netlify/functions/_generated/agents.json")] = process.argv.slice(2);
  const agents = await buildAgentsIndex(root);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(agents, null, 2));
  console.log(`wrote ${agents.length} agents to ${out}`);
}
