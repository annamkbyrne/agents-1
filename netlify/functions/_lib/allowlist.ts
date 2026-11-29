// Path allow-list for Agent Console proposals and read tools.
// Port of knowledge/security-expert/examples/allow-list.mjs, plus the v1 console-isolation deny
// entries (docs/security/threat-model.md R10) and the Approve-screen flags (R12).
// Canonical rules: docs/04-agent-console.md ("Allow-list of paths agents may change").
// Checked when a proposal is created AND again when the owner clicks Approve (R9).
// Changing these rules needs the security-expert and an owner-reviewed pull request.

const ALLOW: readonly RegExp[] = [
  /^src\/content\/(articles|trainings|downloads)\/[a-z0-9-]+\.mdx?$/,
  /^src\/(pages|components|layouts|styles)\/[A-Za-z0-9/_-]+\.(astro|css|ts|tsx|md)$/,
  /^public\/images\/[a-z0-9/_-]+\.(png|jpg|jpeg|webp|svg)$/,
  /^docs\/[a-z0-9-]+\.md$/,
];

/** docs/04 deny-list. DENY always wins over ALLOW. */
const DENY_BASE: readonly RegExp[] = [
  /^\.github\//, /^\.claude\//, /^netlify\//, /^netlify\.toml$/,
  /^package(-lock)?\.json$/, /^scripts\//, /^public\/sw\.js$/,
  /(^|\/)\.env/, /\.\./, /^\//, /\\/,
];

/**
 * R10 console isolation. An approved agent change must never rewrite the screen the owner uses to
 * approve agent changes, the login page, or server routes. Case-insensitive and extension-agnostic
 * (".md", ".ts" pages also produce a /console or /login route), which is stricter than R10.1's
 * literal text, never looser.
 */
const DENY_CONSOLE: readonly RegExp[] = [
  /^src\/pages\/console(\/|\.[a-z]+$)/i,
  /^src\/pages\/login(\/|\.[a-z]+$)/i,
  /^src\/components\/console\//i,
  /^src\/layouts\/console\//i,
  /^src\/styles\/console\//i,
  /^src\/pages\/api\//i,
  /^docs\/04-agent-console\.md$/i,
];

const DENY: readonly RegExp[] = [...DENY_BASE, ...DENY_CONSOLE];

const SECRET_PATTERNS: readonly RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{8,}/,
  /github_pat_[A-Za-z0-9_]{8,}/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /scrypt\$\d+\$/,
];

export const LIMITS = { maxFiles: 20, maxFileBytes: 204800, maxTotalBytes: 1048576 } as const satisfies {
  maxFiles: 20; maxFileBytes: 204800; maxTotalBytes: 1048576;
};

export type ProposedFile = { path: string; action: "create" | "update" | "delete"; content?: string };

const ACTIONS = new Set(["create", "update", "delete"]);

/** Returns null if the path is allowed, otherwise a short reason. */
export function checkPath(path: unknown): string | null {
  if (typeof path !== "string" || path.length === 0 || path.length > 300) return "invalid path";
  if (path.includes("\0")) return "NUL byte";
  if (path.includes("\\")) return "backslash";
  if (path.startsWith("/")) return "absolute path";
  if (path.split("/").some((seg) => seg === ".." || seg === "." || seg === "")) return "dot or empty segment";
  if (path !== path.normalize("NFC")) return "non-normalised unicode";
  // Control and non-ASCII characters can never match ALLOW, but say why explicitly.
  if (/[^\x21-\x7e]/.test(path)) return "non-ASCII or control character";
  if (DENY.some((re) => re.test(path))) return "denied path";
  if (!ALLOW.some((re) => re.test(path))) return "not on allow-list";
  return null;
}

const LISTABLE_ROOTS: readonly string[] = [
  "src/content/articles", "src/content/trainings", "src/content/downloads",
  "src/pages", "src/components", "src/layouts", "src/styles", "public/images", "docs",
];

/** For the list_files tool: null if the directory may be listed, otherwise a reason. */
export function checkDir(dir: unknown): string | null {
  if (typeof dir !== "string" || dir.length === 0 || dir.length > 200) return "invalid directory";
  const d = dir.replace(/\/+$/, "");
  if (!/^[A-Za-z0-9/_-]+$/.test(d)) return "invalid directory";
  if (d.split("/").some((seg) => seg === "")) return "dot or empty segment";
  if (!LISTABLE_ROOTS.some((root) => d === root || d.startsWith(root + "/"))) return "not on allow-list";
  if (DENY.some((re) => re.test(d + "/"))) return "denied path";
  return null;
}

/** Validates a whole proposal. Never trusts that the input has the declared shape. */
export function checkProposal(files: unknown): { ok: true } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!Array.isArray(files) || files.length === 0) return { ok: false, errors: ["no files"] };
  if (files.length > LIMITS.maxFiles) errors.push(`too many files (${files.length} > ${LIMITS.maxFiles})`);
  let total = 0;
  const seen = new Set<string>();
  for (const raw of files as unknown[]) {
    const f = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const path = f.path;
    const reason = checkPath(path);
    if (reason) { errors.push(`${typeof path === "string" ? path.slice(0, 120) : "(invalid)"}: ${reason}`); continue; }
    const p = path as string;
    if (seen.has(p)) errors.push(`${p}: duplicate`);
    seen.add(p);
    if (typeof f.action !== "string" || !ACTIONS.has(f.action)) { errors.push(`${p}: bad action`); continue; }
    if (f.action === "delete") continue; // any content is dropped when stored
    if (typeof f.content !== "string") { errors.push(`${p}: content must be text`); continue; }
    const bytes = Buffer.byteLength(f.content, "utf8");
    total += bytes;
    if (bytes > LIMITS.maxFileBytes) errors.push(`${p}: file too large`);
    // "Text only": a NUL byte means binary.
    if (f.content.includes("\0")) errors.push(`${p}: content must be text`);
    if (SECRET_PATTERNS.some((re) => re.test(f.content as string))) errors.push(`${p}: looks like it contains a secret`);
  }
  if (total > LIMITS.maxTotalBytes) errors.push("proposal too large");
  return errors.length ? { ok: false, errors } : { ok: true };
}

// ---------------------------------------------------------------------------------------------
// R12 Approve-screen flags. Warnings that ask the owner to look closer; never a substitute for DENY.

export type RiskFlag =
  | "outside-content"
  | "external-link"
  | "script-tag"
  | "dangerous-code"
  | "hidden-characters"
  | "svg-active-content"
  | "security-sensitive-doc"
  | "deletes-file";

const DANGEROUS_CODE: readonly RegExp[] = [
  /is:inline/, /set:html/, /innerHTML/, /outerHTML/, /insertAdjacentHTML/, /\beval\s*\(/, /new\s+Function\b/,
  /\bfetch\s*\(/, /XMLHttpRequest/, /navigator\.sendBeacon/, /window\.open/, /\bimport\s*\(/,
  // Navigation sinks only. A bare /\blocation\b/ flagged every article that mentions a location.
  /\b(?:window|document|self|top|parent)\.location\b/, /(?<![\w.])location\.(?:href|assign|replace)\b/,
  /process\.env/, /import\.meta\.env/, /document\.write/,
  // Build-time code (.astro front matter, src/pages/*.ts endpoints) can read the repo, including
  // agent prompts in .claude/ and netlify/functions/_generated/, and write it into dist/ (T2, LLM07).
  /\bfrom\s+["'](?:node:)?(?:fs|fs\/promises|child_process|os|net|http|https|worker_threads|vm)["']/,
  /\brequire\s*\(/, /["']node:[a-z_/]+["']/, /\bimport\.meta\.glob\b/, /\breadFile(?:Sync)?\s*\(/,
  /\bprocess\.(?:binding|dlopen|mainModule)\b/, /\bglobalThis\s*\[/,
];

/** Bidi controls (Trojan Source) and zero-width characters (R8.5). */
export const HIDDEN_CHARS = /[‪-‮⁦-⁩​-‍﻿]/;
const HIDDEN_CHARS_G = /[‪-‮⁦-⁩​-‍﻿]/g;

/**
 * Absolute (http/https) and protocol-relative (//host) URLs. A protocol-relative URL counts only
 * after a quote, "(", "=" or whitespace: src="//x", ](//x), url(//x), href=//x. That skips
 * paths like "a//b"; a "// comment" in code may still count, which errs towards flagging.
 */
const URL_RE = /(?:\bhttps?:\/\/|(?<=["'(=\s])\/\/)[^\s"'<>)\]]+/gi;

function urls(text: string): Set<string> {
  return new Set(text.match(URL_RE) ?? []);
}

/** R10.3: docs 01 to 05 and the roster are security-sensitive. */
export function isSecuritySensitiveDoc(path: string): boolean {
  return /^docs\/0[1-5]-[a-z0-9-]+\.md$/.test(path) || path === "docs/expert-roster.md" || path.startsWith("docs/security/");
}

/**
 * Flags for one proposed file. Pass the current content (at baseSha) to flag only URLs that are new;
 * without it every absolute URL counts as new.
 */
export function riskFlags(file: ProposedFile, oldContent?: string | null): RiskFlag[] {
  const flags = new Set<RiskFlag>();
  const path = String(file.path);
  if (!path.startsWith("src/content/")) flags.add("outside-content");
  if (isSecuritySensitiveDoc(path)) flags.add("security-sensitive-doc");
  if (file.action === "delete") flags.add("deletes-file");
  if (HIDDEN_CHARS.test(path)) flags.add("hidden-characters");
  const content = typeof file.content === "string" ? file.content : "";
  if (content) {
    if (/<script/i.test(content)) flags.add("script-tag");
    if (DANGEROUS_CODE.some((re) => re.test(content))) flags.add("dangerous-code");
    if (HIDDEN_CHARS.test(content)) flags.add("hidden-characters");
    const before = urls(oldContent ?? "");
    for (const u of urls(content)) if (!before.has(u)) { flags.add("external-link"); break; }
    if (/\.svg$/i.test(path) && (/<script/i.test(content) || /\son[a-z]+\s*=/i.test(content) || /href\s*=\s*["']?\s*javascript:/i.test(content))) {
      flags.add("svg-active-content");
    }
  }
  return [...flags];
}

/** Makes bidi and zero-width characters visible as text markers, e.g. "[U+202E]" (R8.5). */
export function revealHiddenChars(text: string): string {
  return text.replace(HIDDEN_CHARS_G, (c) => `[U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}]`);
}
