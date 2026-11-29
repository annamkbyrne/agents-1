// axe (WCAG 2.0/2.1/2.2 A and AA) on the main pages in light and dark.
// `astro preview` runs no Edge gate, so /library/** renders without a session. When BASE_URL points at
// netlify dev or a preview, the role-claim cookie from the sign-cookie helper gets past the gate
// (SESSION_SECRET must be the test secret there).
// Serious and critical violations fail; others are attached as annotations (accessibility-testing skill).
// Automated tools find only part of the problems: manual keyboard, zoom and screen-reader passes still apply.
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { roleCookieFor } from "../helpers/sign-cookie.ts";

const DIST = join(process.cwd(), "dist");

/** First built page under dist/library/<section>/<id>/, or null so the test can fail loudly. */
function firstPage(section: string): string | null {
  const dir = join(DIST, "library", section);
  if (!existsSync(dir)) return null;
  const id = readdirSync(dir, { withFileTypes: true }).find((d) => d.isDirectory() && existsSync(join(dir, d.name, "index.html")));
  return id ? `/library/${section}/${id.name}/` : null;
}

const pages: [string, string | null][] = [
  ["home", "/"],
  ["login", "/login/"],
  ["offline", "/offline/"],
  ["library", "/library/"],
  ["article", firstPage("articles")],
  ["training", firstPage("trainings")],
  ["download", firstPage("downloads")],
  // Route not in the v1 architecture tree yet; the test fails until the frontend-engineer builds it.
  ["account", "/library/account/"],
];

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

for (const [name, path] of pages) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${name} has no serious or critical axe violations (${colorScheme})`, async ({ page, context, baseURL }) => {
      expect(path, `no built page found for "${name}" (is dist/ built and does the content exist?)`).not.toBeNull();
      // The cookie is Secure, so the browser only stores it over https (not on http://localhost preview).
      if (process.env.BASE_URL?.startsWith("https://") && baseURL) await context.addCookies([roleCookieFor(baseURL, "client")]);
      await page.emulateMedia({ colorScheme });
      const response = await page.goto(path!);
      expect(response?.status(), `GET ${path}`).toBe(200);
      const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      const blocking = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      for (const v of violations.filter((x) => !blocking.includes(x))) {
        test.info().annotations.push({ type: "axe-minor", description: `${v.id} (${v.impact}): ${v.help}` });
      }
      expect(blocking.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) }))).toEqual([]);
    });
  }
}
