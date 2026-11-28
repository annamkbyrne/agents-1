import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseColor as c, contrast, worstOnGlass, readTokens } from "./contrast.mjs";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");

test("WCAG formula sanity: black on white is 21:1, same colour is 1:1", () => {
  assert.equal(Math.round(contrast(c("#000000"), c("#ffffff"))), 21);
  assert.equal(contrast(c("#777777"), c("#777777")), 1);
});

for (const mode of ["light", "dark"]) {
  const t = readTokens(css, mode);
  test(`${mode}: text pairs meet 4.5:1`, () => {
    for (const [fg, bg] of [["color-text", "color-bg"], ["color-text", "color-surface"], ["color-text-muted", "color-surface"],
      ["color-text-muted", "color-bg"], ["color-accent", "color-surface"], ["color-accent", "color-bg"], ["color-danger", "color-surface"]]) {
      const ratio = contrast(c(t[fg]), c(t[bg]));
      assert.ok(ratio >= 4.5, `${mode} ${fg} on ${bg} = ${ratio.toFixed(2)}`);
    }
  });
  test(`${mode}: text on glass stays >= 4.5:1 over the worst backdrop`, () => {
    const backdrops = ["#000000", "#ffffff", "#ff3b30", "#0a84ff", "#34c759", "#ffcc00"].map(c); // photos can be any colour
    for (const fg of ["color-text", "color-accent"]) {
      const ratio = worstOnGlass(c(t[fg]), c(t["glass-tint"]), backdrops);
      assert.ok(ratio >= 4.5, `${mode} ${fg} on glass = ${ratio.toFixed(2)}`);
    }
  });
}

test("a too-clear glass tint fails, which is why we use the regular (strong tint) style", () => {
  const t = readTokens(css, "light");
  const ratio = worstOnGlass(c(t["color-text"]), c("rgb(255 255 255 / 0.2)"), [c("#000000")]);
  assert.ok(ratio < 4.5);
});
