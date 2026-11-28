// Validates the whole agent team against the Claude Code formats (docs/subagent-and-skill-formats.md)
// and this repo's rules. Usage: node validate-team.mjs <repoRoot>   (exit code 1 on problems)
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";

const fm = (text) => { const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text); return m ? { meta: parse(m[1]) ?? {}, body: m[2] } : null; };
const exists = (p) => stat(p).then(() => true, () => false);
const MODELS = new Set(["sonnet", "opus", "haiku", "fable", "inherit"]);

export async function validateTeam(root) {
  const problems = [];
  const agentsDir = join(root, ".claude/agents");
  const agentFiles = (await readdir(agentsDir)).filter((f) => f.endsWith(".md"));
  const skillNames = new Set((await readdir(join(root, ".claude/skills"))));
  let descriptionChars = 0;

  for (const skill of skillNames) {
    const parsed = fm(await readFile(join(root, ".claude/skills", skill, "SKILL.md"), "utf8").catch(() => ""));
    if (!parsed) { problems.push(`skill ${skill}: missing SKILL.md front matter`); continue; }
    const { meta, body } = parsed;
    if (meta.name !== skill) problems.push(`skill ${skill}: name "${meta.name}" must match its folder`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(skill)) problems.push(`skill ${skill}: name must be lowercase words with hyphens`);
    if (!meta.description) problems.push(`skill ${skill}: description missing`);
    if (`${meta.description ?? ""}${meta.when_to_use ?? ""}`.length > 1536) problems.push(`skill ${skill}: description + when_to_use over 1,536 chars`);
    if (meta["disable-model-invocation"] === true) problems.push(`skill ${skill}: disable-model-invocation blocks preloading into subagents`);
    if (body.split("\n").length > 500) problems.push(`skill ${skill}: over 500 lines`);
  }

  for (const file of agentFiles) {
    const parsed = fm(await readFile(join(agentsDir, file), "utf8"));
    if (!parsed) { problems.push(`${file}: missing front matter`); continue; }
    const { meta, body } = parsed;
    const id = file.replace(/\.md$/, "");
    if (meta.name !== id) problems.push(`${file}: name "${meta.name}" should equal the file name`);
    if (!meta.name || meta.name.includes(":") || meta.name.startsWith("-") || meta.name.length > 256) problems.push(`${file}: invalid name`);
    if (!meta.description) problems.push(`${file}: description is required`);
    descriptionChars += (meta.description ?? "").length;
    if (meta.model && !MODELS.has(meta.model) && !/^claude-[a-z0-9-]+$/.test(meta.model)) problems.push(`${file}: unknown model ${meta.model}`);
    const tools = String(meta.tools ?? "");
    if (/\bAgent\b|\bTask\(/.test(tools) && id !== "orchestrator") problems.push(`${file}: only the orchestrator may spawn agents`);
    if (/bypassPermissions/.test(String(meta.permissionMode ?? ""))) problems.push(`${file}: bypassPermissions is not allowed`);
    const skills = meta.skills ?? [];
    if (skills.length > 32) problems.push(`${file}: only the first 32 skills are preloaded`);
    for (const s of skills) if (!skillNames.has(s)) problems.push(`${file}: skill not found: ${s}`);
    if (!/## Handoff/.test(body)) problems.push(`${file}: missing the Handoff block`);
    if (!/## Before you answer/.test(body)) problems.push(`${file}: missing the "Before you answer" section`);
    if (!body.includes(`knowledge/${id}/`)) problems.push(`${file}: "Before you answer" must point at knowledge/${id}/`);
    for (const sub of ["docs", "examples"]) {
      const dir = join(root, "knowledge", id, sub);
      if (!(await exists(dir)) || (await readdir(dir)).length === 0) problems.push(`${file}: knowledge/${id}/${sub}/ is missing or empty`);
    }
    const docsDir = join(root, "knowledge", id, "docs");
    if (await exists(docsDir)) for (const d of await readdir(docsDir)) {
      const text = await readFile(join(docsDir, d), "utf8");
      if (!/https:\/\//.test(text)) problems.push(`knowledge/${id}/docs/${d}: no source link`);
    }
  }
  if (descriptionChars / 4 > 15000) problems.push("agent descriptions exceed the ~15,000-token description budget");
  return { problems, agents: agentFiles.length, skills: skillNames.size };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { problems, agents, skills } = await validateTeam(process.argv[2] ?? ".");
  console.log(problems.length ? problems.join("\n") : `team OK: ${agents} agents, ${skills} skills`);
  process.exitCode = problems.length ? 1 : 0;
}
