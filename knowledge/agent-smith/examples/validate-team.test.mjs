import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { validateTeam } from "./validate-team.mjs";

test("the real team in this repo passes every rule", async () => {
  const root = join(fileURLToPath(new URL(".", import.meta.url)), "../../..");
  const { problems, agents, skills } = await validateTeam(root);
  assert.deepEqual(problems, []);
  assert.equal(agents, 17);
  assert.equal(skills, 94);
});
