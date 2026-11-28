// Path allow-list for Agent Console proposals.
// Rules: docs/04-agent-console.md ("Allow-list of paths agents may change").
// Checked when a proposal is created AND again when the owner clicks Approve.

const ALLOW = [
  /^src\/content\/(articles|trainings|downloads)\/[a-z0-9-]+\.mdx?$/,
  /^src\/(pages|components|layouts|styles)\/[A-Za-z0-9/_-]+\.(astro|css|ts|tsx|md)$/,
  /^public\/images\/[a-z0-9/_-]+\.(png|jpg|jpeg|webp|svg)$/,
  /^docs\/[a-z0-9-]+\.md$/,
];

const DENY = [
  /^\.github\//, /^\.claude\//, /^netlify\//, /^netlify\.toml$/,
  /^package(-lock)?\.json$/, /^scripts\//, /^public\/sw\.js$/,
  /(^|\/)\.env/,
];

const SECRET_PATTERNS = [/sk-ant-[A-Za-z0-9_-]{8,}/, /github_pat_[A-Za-z0-9_]{8,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];

export const LIMITS = { maxFiles: 20, maxFileBytes: 200 * 1024, maxTotalBytes: 1024 * 1024 };

/** Returns null if the path is allowed, otherwise a reason string. */
export function checkPath(path) {
  if (typeof path !== "string" || path.length === 0 || path.length > 300) return "invalid path";
  if (path.includes("\0")) return "NUL byte";
  if (path.includes("\\")) return "backslash";
  if (path.startsWith("/")) return "absolute path";
  if (path.split("/").some((seg) => seg === ".." || seg === "." || seg === "")) return "dot or empty segment";
  if (path !== path.normalize("NFC")) return "non-normalised unicode";
  if (DENY.some((re) => re.test(path))) return "denied path";
  if (!ALLOW.some((re) => re.test(path))) return "not on allow-list";
  return null;
}

/** Validates a whole proposal. Returns { ok: true } or { ok: false, errors: [...] }. */
export function checkProposal(files) {
  const errors = [];
  if (!Array.isArray(files) || files.length === 0) return { ok: false, errors: ["no files"] };
  if (files.length > LIMITS.maxFiles) errors.push(`too many files (${files.length} > ${LIMITS.maxFiles})`);
  let total = 0;
  const seen = new Set();
  for (const f of files) {
    const reason = checkPath(f?.path);
    if (reason) { errors.push(`${f?.path}: ${reason}`); continue; }
    if (seen.has(f.path)) errors.push(`${f.path}: duplicate`);
    seen.add(f.path);
    if (!["create", "update", "delete"].includes(f.action)) errors.push(`${f.path}: bad action`);
    if (f.action !== "delete") {
      if (typeof f.content !== "string") { errors.push(`${f.path}: content must be text`); continue; }
      const bytes = Buffer.byteLength(f.content, "utf8");
      total += bytes;
      if (bytes > LIMITS.maxFileBytes) errors.push(`${f.path}: file too large`);
      if (SECRET_PATTERNS.some((re) => re.test(f.content))) errors.push(`${f.path}: looks like it contains a secret`);
    }
  }
  if (total > LIMITS.maxTotalBytes) errors.push("proposal too large");
  return errors.length ? { ok: false, errors } : { ok: true };
}
