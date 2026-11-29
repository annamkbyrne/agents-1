// Vitest globalSetup: build the git-ignored agents index before any test runs (clean checkout safe).
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export default function setup(): void {
  const root = fileURLToPath(new URL("..", import.meta.url));
  execFileSync(process.execPath, ["scripts/build-agents-index.mjs", "."], { cwd: root, stdio: "inherit" });
}
