import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildAgentsIndex, parsePersona, publicView as scriptPublicView, resolveModel, splitFrontMatter } from "../../scripts/build-agents-index.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));

describe("scripts/build-agents-index.mjs against the real .claude/agents", () => {
  it("indexes all 17 agents with names, personalities and inlined skills", async () => {
    const agents = await buildAgentsIndex(root);
    expect(agents).toHaveLength(17);
    const by = Object.fromEntries(agents.map((a: any) => [a.id, a]));
    expect(by["ux-designer-apple-hig"]).toMatchObject({ name: "Wren" });
    expect(by["api-integration-expert"]).toMatchObject({ name: "Quinn" });
    expect(by["orchestrator"].name).toBe("Juno");
    for (const a of agents) {
      expect(a.name, a.id).toMatch(/^[A-Z][a-z]+$/);
      expect(a.personality.length, a.id).toBeGreaterThan(20);
      expect(a.personality, a.id).not.toMatch(/Introduce yourself|\*\*|Your name is/);
      expect(a.skills.length, a.id).toBeGreaterThan(0);
      expect(a.excerpt.length, a.id).toBeGreaterThan(0);
      expect(a.system, a.id).toContain("<skill name=");
    }
    expect(by["orchestrator"].model).toBe("claude-opus-5-5");
    expect(new Set(agents.map((a: any) => a.name)).size).toBe(17);
  });

  it("the CLI writes the index to the output path it is given", () => {
    const out = join(tmpdir(), `agents-${process.pid}.json`);
    const log = execFileSync("node", ["scripts/build-agents-index.mjs", ".", out], { cwd: root, encoding: "utf8" });
    expect(log).toContain("wrote 17 agents");
    expect(JSON.parse(readFileSync(out, "utf8"))).toHaveLength(17);
  });

  it("parses the persona and drops the instruction sentence", () => {
    const body = "# X\n\n## Your name and personality\n\nYour name is **Wren**. Curious, warm and user-first. Asks \"why?\". Introduce yourself as Wren when it helps.\n\n## Next\n\nx";
    expect(parsePersona(body)).toEqual({ name: "Wren", personality: 'Curious, warm and user-first. Asks "why?".' });
    expect(parsePersona("no section")).toEqual({ name: "", personality: "" });
  });

  it("model mapping is an allow-list", () => {
    expect(resolveModel("sonnet")).toBe("claude-sonnet-5-5");
    expect(resolveModel(undefined)).toBe("claude-opus-5-5");
    expect(resolveModel("claude-fable-5-2")).toBe("claude-fable-5-2");
    expect(() => resolveModel("gpt-9")).toThrow();
    expect(() => resolveModel("constructor")).toThrow();
  });

  it("front matter parsing", () => {
    const { meta, body } = splitFrontMatter("---\nname: x\nskills:\n  - a\n---\n\n# X\nHello");
    expect(meta).toEqual({ name: "x", skills: ["a"] });
    expect(body).toBe("# X\nHello");
    expect(() => splitFrontMatter("no front matter")).toThrow();
  });

  async function tmpRepo(agents: Record<string, string>, skills: Record<string, string>) {
    const dir = await mkdtemp(join(tmpdir(), "idx-"));
    await mkdir(join(dir, ".claude/agents"), { recursive: true });
    for (const [n, t] of Object.entries(agents)) await writeFile(join(dir, ".claude/agents", n), t);
    for (const [n, t] of Object.entries(skills)) { await mkdir(join(dir, ".claude/skills", n), { recursive: true }); await writeFile(join(dir, ".claude/skills", n, "SKILL.md"), t); }
    return dir;
  }
  const agent = (name: string, extra = "") => `---\nname: ${name}\ndescription: d\n${extra}skills:\n  - s1\n---\n# ${name}\n\nBody.\n`;

  it("fails the build on a duplicate name, a missing skill or a disallowed model", async () => {
    const skills = { s1: "---\nname: s1\n---\nSkill body" };
    await expect(buildAgentsIndex(await tmpRepo({ "a.md": agent("same"), "b.md": agent("same") }, skills))).rejects.toThrow(/duplicate/);
    await expect(buildAgentsIndex(await tmpRepo({ "a.md": agent("a") }, {}))).rejects.toThrow(/skill not found: s1/);
    await expect(buildAgentsIndex(await tmpRepo({ "a.md": agent("a", "model: gpt-9\n") }, skills))).rejects.toThrow(/model not allowed/);
    await expect(buildAgentsIndex(await tmpRepo({ "a.md": agent("a").replace("s1", "../../etc") }, skills))).rejects.toThrow(/invalid skill name/);
  });

  it("script publicView drops the system prompt", async () => {
    expect(scriptPublicView(await buildAgentsIndex(root)).every((a: any) => !("system" in a))).toBe(true);
  });
});

describe("netlify/functions/_lib/agents.ts", () => {
  let libUrl = "";
  beforeAll(async () => {
    // The JSON is git-ignored build output that the loader imports by relative path. Build it in the OS temp
    // dir next to a copy of the loader, so `npm test` never writes into the repo (and works before `npm run build`).
    const dir = await mkdtemp(join(tmpdir(), "agents-lib-"));
    await mkdir(join(dir, "_lib"));
    await mkdir(join(dir, "_generated"));
    execFileSync("node", ["scripts/build-agents-index.mjs", ".", join(dir, "_generated/agents.json")], { cwd: root });
    await copyFile(join(root, "netlify/functions/_lib/agents.ts"), join(dir, "_lib/agents.ts"));
    libUrl = pathToFileURL(join(dir, "_lib/agents.ts")).href;
  });

  it("loads the bundled index, finds agents and never exposes system prompts", async () => {
    const { loadAgents, getAgent, publicView } = await import(/* @vite-ignore */ libUrl);
    expect(loadAgents()).toHaveLength(17);
    const quinn = getAgent("api-integration-expert");
    expect(quinn?.system.length).toBeGreaterThan(1000);
    expect(quinn?.name).toBe("Quinn");
    expect(getAgent("nope")).toBeNull();
    expect(getAgent("__proto__")).toBeNull();

    const view = publicView(loadAgents());
    expect(view).toHaveLength(17);
    const text = JSON.stringify(view);
    expect(text).not.toContain('"system"');
    for (const a of loadAgents()) expect(text).not.toContain(a.system.slice(-80));
    expect(Object.keys(view[0]).sort()).toEqual(["description", "excerpt", "id", "model", "name", "personality", "skills"]);
  });
});
