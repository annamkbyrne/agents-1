// [e2e] Agent Console in the browser: ST-35 (agent reply escaping), ST-36 (proposal fields, bidi marker),
// Wren's checkbox gate, the confirm dialog (focus, Tab wrap, Escape, focus return), publish, and axe.
// Under test: src/pages/console/index.astro, src/components/console/*.
//
// Runs against `astro preview` (no Edge gate, no Functions). EVERY /api/** call is mocked here with page.route:
// no real Claude or GitHub call is possible. The owner-only gate itself is covered by tests/functions/*.test.ts
// and the @preview checks in security.spec.ts.
import { expect, test, type Page, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.use({ serviceWorkers: "block" });

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const BIDI = "‮";

const AGENT = { id: "content-editor", name: "Edie", personality: "Careful and kind.", description: "Edits articles.", model: "claude-sonnet-5-5", excerpt: "Edits articles." };

interface FileView { path: string; action: "create" | "update" | "delete"; oldContent: string | null; newContent: string | null; flags: string[]; blocked: string | null }
function proposalView(over: { id?: string; title?: string; summary?: string; status?: string; hidden?: boolean; files?: FileView[]; loadErrors?: number } = {}) {
  const files = over.files ?? [
    { path: "src/content/articles/raise-your-prices.md", action: "update", oldContent: "# Raise your prices\nOld line\n", newContent: "# Raise your prices\nNew line\n", flags: [], blocked: null },
  ];
  return {
    proposal: {
      id: over.id ?? "prop_aaaaaaaaaaaaaaaaaaaaaaaa", status: over.status ?? "pending", agentId: AGENT.id, title: over.title ?? "Tighten the pricing article",
      summary: over.summary ?? "One line changed.", baseSha: "b".repeat(40), fileCount: files.length, flags: [], hiddenCharacters: over.hidden ?? false, source: {},
    },
    files, loadErrors: over.loadErrors ?? 0,
  };
}

interface Api {
  calls: { method: string; path: string; body: unknown; headers: Record<string, string> }[];
  /** Replace the response for one "METHOD /path" (exact). */
  on: (key: string, handler: (route: Route) => unknown) => void;
}

/** Mocks every /api/** call. Anything not handled is a 404, so a stray real-looking call is visible in `calls`. */
async function mockApi(page: Page, proposals: ReturnType<typeof proposalView>[] = []): Promise<Api> {
  const calls: Api["calls"] = [];
  const handlers = new Map<string, (route: Route) => unknown>();
  await page.route("**/api/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let body: unknown = null;
    try { body = req.postDataJSON(); } catch { /* no body */ }
    calls.push({ method: req.method(), path, body, headers: req.headers() });
    const custom = handlers.get(`${req.method()} ${path}`);
    if (custom) return custom(route);
    if (path === "/api/agents") return route.fulfill(json({ agents: [AGENT] }));
    if (path === "/api/proposals") return route.fulfill(json({ proposals: proposals.map((p) => ({ ...p.proposal, createdAt: Date.UTC(2026, 10, 1) })) }));
    const m = /^\/api\/proposals\/([^/]+)$/.exec(path);
    if (m) {
      const p = proposals.find((x) => x.proposal.id === m[1]);
      return p ? route.fulfill(json(p)) : route.fulfill(json({ error: { code: "not_found", message: "No such proposal" } }, 404));
    }
    return route.fulfill(json({ error: { code: "not_found", message: "unmocked" } }, 404));
  });
  return { calls, on: (key, h) => void handlers.set(key, h) };
}

const sse = (events: [string, unknown][]) => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join("");

/** Resolves when every running CSS/Web animation (the dialog fade-in) has finished, so axe sees final colours. */
const settled = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)).then(() => document.getAnimations().length));

async function expectNoSeriousAxe(page: Page, scope?: string) {
  let b = new AxeBuilder({ page }).withTags(TAGS);
  if (scope) b = b.include(scope);
  const { violations } = await b.analyze();
  const blocking = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of violations.filter((x) => !blocking.includes(x))) test.info().annotations.push({ type: "axe-minor", description: `${v.id} (${v.impact}): ${v.help}` });
  expect(blocking.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) }))).toEqual([]);
}

/** Fails the test if any JavaScript dialog (alert, confirm, prompt) opens: an XSS payload ran. */
function failOnDialog(page: Page): string[] {
  const seen: string[] = [];
  page.on("dialog", (d) => { seen.push(`${d.type()}: ${d.message()}`); void d.dismiss(); });
  return seen;
}

test.describe("home", () => {
  test("lists agents from the API and opens the chat", async ({ page }) => {
    await mockApi(page, [proposalView()]);
    await page.goto("/console/");
    await expect(page.getByRole("heading", { level: 1, name: "Console" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Edie/ })).toBeVisible();
    await expect(page.getByLabel("Proposals (1)")).toBeAttached(); // pending count in the tab label
    await page.getByRole("link", { name: /Edie/ }).click();
    await expect(page).toHaveURL(/\?chat=content-editor$/);
    await expect(page.getByRole("heading", { level: 1, name: "Edie" })).toBeVisible();
  });

  test("a 401 from the API shows the sign-in prompt, a 403 says owner only", async ({ page }) => {
    const api = await mockApi(page);
    api.on("GET /api/agents", (r) => r.fulfill(json({ error: { code: "unauthorized", message: "x" } }, 401)));
    await page.goto("/console/");
    await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login/owner?next=/console/");
    api.on("GET /api/agents", (r) => r.fulfill(json({ error: { code: "forbidden", message: "x" } }, 403)));
    await page.reload();
    await expect(page.getByRole("heading", { name: "Owner only" })).toBeVisible();
  });

  test("axe: home, light and dark", async ({ page }) => {
    await mockApi(page, [proposalView()]);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto("/console/");
      await expect(page.getByRole("link", { name: /Edie/ })).toBeVisible();
      await settled(page);
      await expectNoSeriousAxe(page);
    }
  });
});

test.describe("chat: agent output is text only (ST-35)", () => {
  const PAYLOADS = [
    "<img src=x onerror=alert(1)>",
    "<script>alert(1)</script>",
    "[x](javascript:alert(1))",
    '<a href="data:text/html,<script>alert(1)</script>">click</a>',
    "![tracking](https://evil.example/pixel.png)",
  ];

  test("HTML, script, javascript: and data: payloads show as text; nothing runs or loads", async ({ page }) => {
    const dialogs = failOnDialog(page);
    const evil: string[] = [];
    await page.route((u) => u.hostname === "evil.example", (r) => { evil.push(r.request().url()); return r.abort(); });
    const api = await mockApi(page);
    api.on("POST /api/agents/chat", (r) =>
      r.fulfill({
        status: 200,
        headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
        body: sse([
          ["meta", { conversationId: "conv_1" }],
          ["delta", { text: PAYLOADS.join("\n") }],
          ["proposal", { id: "prop_bbbbbbbbbbbbbbbbbbbbbbbb", title: "<svg onload=alert(1)> card", fileCount: 1, flags: ["script-tag"], status: "pending" }],
          ["done", { stopReason: "end_turn" }],
        ]),
      }));

    await page.goto("/console/?chat=content-editor");
    await page.getByLabel("Message to Edie").fill("hello");
    await page.getByRole("button", { name: "Send" }).click();

    const root = page.locator("#console-root");
    for (const p of PAYLOADS) await expect(root.getByText(p, { exact: false }).first()).toBeVisible();
    await expect(root.getByText("<svg onload=alert(1)> card")).toBeVisible();

    const dom = await root.evaluate((el) => ({
      img: el.querySelectorAll("img").length,
      script: el.querySelectorAll("script").length,
      svg: el.querySelectorAll("svg").length,
      badLinks: [...el.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")!).filter((h) => /^\s*(javascript|data):/i.test(h)),
      handlers: [...el.querySelectorAll("*")].flatMap((n) => n.getAttributeNames().filter((a) => a.startsWith("on"))),
      cardLink: el.querySelector("article a")?.getAttribute("href"),
    }));
    expect(dom).toMatchObject({ img: 0, script: 0, svg: 0, badLinks: [], handlers: [], cardLink: "/console/?proposal=prop_bbbbbbbbbbbbbbbbbbbbbbbb" });
    expect(dialogs).toEqual([]);
    expect(evil, "no request to the Markdown image host").toEqual([]);
    // Request shape: same-origin JSON POST, no credentials in the body.
    const chat = api.calls.find((c) => c.path === "/api/agents/chat")!;
    expect(chat.body).toEqual({ agentId: "content-editor", message: "hello" });
    expect(chat.headers["content-type"]).toBe("application/json");
  });

  test("an SSE error event and an API error message are shown as text", async ({ page }) => {
    const dialogs = failOnDialog(page);
    const api = await mockApi(page);
    api.on("POST /api/agents/chat", (r) => r.fulfill(json({ error: { code: "upstream", message: "<img src=x onerror=alert(1)> failed" }, requestId: "req-1" }, 502)));
    await page.goto("/console/?chat=content-editor");
    await page.getByLabel("Message to Edie").fill("hi");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("<img src=x onerror=alert(1)> failed")).toBeVisible();
    await expect(page.getByText("Reference req-1")).toBeVisible();
    expect(await page.locator("#console-root img").count()).toBe(0);
    expect(dialogs).toEqual([]);
  });

  test("a 401 on send keeps the draft message visible and offers sign in", async ({ page }) => {
    const api = await mockApi(page);
    api.on("POST /api/agents/chat", (r) => r.fulfill(json({ error: { code: "unauthorized", message: "x" } }, 401)));
    await page.goto("/console/?chat=content-editor");
    await page.getByLabel("Message to Edie").fill("keep me");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Your session has ended")).toBeVisible();
    await expect(page.getByRole("log").getByText("keep me")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login/owner?next=/console/");
  });

  test("axe: chat with a reply and a proposal card", async ({ page }) => {
    const api = await mockApi(page);
    api.on("POST /api/agents/chat", (r) =>
      r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse([["meta", { conversationId: "c" }], ["delta", { text: "Here is a draft." }], ["proposal", { id: "prop_cccccccccccccccccccccccc", title: "Tighten the pricing article", fileCount: 2, flags: ["outside-content"], status: "pending" }], ["done", { stopReason: "end_turn" }]]) }));
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto("/console/?chat=content-editor");
      await page.getByLabel("Message to Edie").fill("hello");
      await page.getByRole("button", { name: "Send" }).click();
      await expect(page.getByRole("article", { name: /Proposal: Tighten/ })).toBeVisible();
      await settled(page);
      await expectNoSeriousAxe(page);
    }
  });
});

test.describe("review: hostile proposal text (ST-36)", () => {
  test("title, summary, path and file content with markup and U+202E render as text with a visible marker", async ({ page }) => {
    const dialogs = failOnDialog(page);
    const title = `<svg onload=alert(1)> Fix${BIDI}gnp.md`;
    const view = proposalView({
      title,
      summary: `Summary <svg onload=alert(1)> ${BIDI}reversed`,
      hidden: true,
      files: [{ path: `src/content/articles/x${BIDI}.md`, action: "update", oldContent: "safe\n", newContent: `<svg onload=alert(1)>\n${BIDI}hidden\n`, flags: ["hidden-characters", "svg-active-content"], blocked: null }],
    });
    await mockApi(page, [view]);
    await page.goto(`/console/?proposal=${view.proposal.id}`);

    const root = page.locator("#console-root");
    await expect(root.getByRole("heading", { level: 1 })).toContainText("<svg onload=alert(1)> Fix[U+202E]gnp.md");
    await expect(root.getByText("Summary <svg onload=alert(1)> [U+202E]reversed")).toBeVisible();
    await expect(root.getByRole("heading", { level: 2 })).toContainText("x[U+202E].md");
    await expect(root.locator(".c-diff__code", { hasText: "<svg onload=alert(1)>" })).toBeVisible();
    await expect(root.locator(".c-diff__code", { hasText: "[U+202E]hidden" })).toBeVisible();
    await expect(root.getByText("The title or summary contains hidden characters")).toBeVisible(); // the warning banner
    await expect(root.getByText("SVG with active content", { exact: true })).toBeVisible(); // flag chip
    await expect(root.getByText("Hidden characters", { exact: true })).toBeVisible(); // flag chip

    expect(await root.evaluate((el) => el.querySelectorAll("svg, script, img").length)).toBe(0);
    expect(await root.evaluate((el) => el.textContent!.includes("‮")), "raw bidi character must not reach the DOM").toBe(false);
    expect(dialogs).toEqual([]);
  });

  test("an API error message with markup is shown as text", async ({ page }) => {
    const dialogs = failOnDialog(page);
    const api = await mockApi(page);
    api.on("GET /api/proposals/prop_dddddddddddddddddddddddd", (r) => r.fulfill(json({ error: { code: "internal", message: `<svg onload=alert(1)> broke${BIDI}` }, requestId: "req-9" }, 500)));
    await page.goto("/console/?proposal=prop_dddddddddddddddddddddddd");
    await expect(page.getByText("<svg onload=alert(1)> broke")).toBeVisible();
    expect(await page.locator("#console-root svg").count()).toBe(0);
    expect(dialogs).toEqual([]);
  });

  test("a protected file blocks approval and says why", async ({ page }) => {
    const view = proposalView({ files: [{ path: ".github/workflows/x.yml", action: "create", oldContent: null, newContent: "on: push\n", flags: ["outside-content"], blocked: "protected" }] });
    await mockApi(page, [view]);
    await page.goto(`/console/?proposal=${view.proposal.id}`);
    await expect(page.getByText("touches a protected file")).toBeVisible();
    await expect(page.getByRole("checkbox")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Approve and publish" })).toHaveAttribute("aria-disabled", "true");
  });
});

test.describe("approve flow: gate, dialog, publish", () => {
  const view = proposalView();
  const PASSWORD = "correct horse battery staple";
  const url = `/console/?proposal=${view.proposal.id}`;
  const approve = (page: Page) => page.getByRole("button", { name: "Approve and publish" });

  test("Approve stays disabled until the box is ticked, and a click while disabled does nothing", async ({ page }) => {
    const api = await mockApi(page, [view]);
    await page.goto(url);
    await expect(approve(page)).toHaveAttribute("aria-disabled", "true");
    await expect(approve(page)).toHaveAccessibleDescription("Tick the box above to approve.");
    await approve(page).click({ force: true }); // Playwright skips aria-disabled buttons unless forced
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const box = page.getByRole("checkbox", { name: "I've read all 1 file change" });
    await box.check();
    await expect(approve(page)).toHaveAttribute("aria-disabled", "false");
    await box.uncheck();
    await expect(approve(page)).toHaveAttribute("aria-disabled", "true");
    expect(api.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  test("dialog: password field has focus, Tab wraps both ways, Escape cancels and returns focus, nothing is sent", async ({ page }) => {
    const api = await mockApi(page, [view]);
    await page.goto(url);
    await page.getByRole("checkbox").check();
    await approve(page).click();

    const dialog = page.getByRole("dialog", { name: "Publish this change?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleDescription(/commits 1 file to the main branch/);
    const pw = dialog.getByLabel("Password");
    await expect(pw).toBeFocused(); // first focusable element; typing in it can't publish
    await expect(pw).toHaveAttribute("type", "password");
    await expect(pw).toHaveAttribute("autocomplete", "current-password");
    await expect(page.locator("body")).toHaveAttribute("data-overlay-open", "");

    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Publish" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(pw).toBeFocused(); // wraps, never reaches the page behind
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByRole("button", { name: "Publish" })).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(approve(page)).toBeFocused();
    await expect(page.locator("body")).not.toHaveAttribute("data-overlay-open", "");
    expect(api.calls.filter((c) => c.method === "POST"), "Escape must not approve").toEqual([]);

    // Cancel button behaves the same.
    await approve(page).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(approve(page)).toBeFocused();
    expect(api.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  test("axe with the dialog open, after its animation has finished (light and dark)", async ({ page }) => {
    await mockApi(page, [view]);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "no-preference" });
      await page.goto(url);
      await page.getByRole("checkbox").check();
      await approve(page).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(await settled(page), "no animation still running").toBe(0);
      await expectNoSeriousAxe(page);
      await page.keyboard.press("Escape");
    }
  });

  test("axe on the review page itself (light and dark)", async ({ page }) => {
    await mockApi(page, [view]);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await settled(page);
      await expectNoSeriousAxe(page);
    }
  });

  test("publish: confirm sends one approve with confirmBaseSha, then shows the commit", async ({ page }) => {
    const api = await mockApi(page, [view]);
    api.on(`POST /api/proposals/${view.proposal.id}/approve`, (r) => r.fulfill(json({ status: "committed", commitSha: "abcdef1234567890", commitUrl: "https://github.com/example/repo/commit/abcdef1234567890" })));
    await page.goto(url);
    await page.getByRole("checkbox").check();
    await approve(page).click();
    await page.getByRole("dialog").getByLabel("Password").fill(PASSWORD);
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();

    await expect(page.getByText("Published. Commit abcdef1")).toBeVisible();
    await expect(page.getByRole("link", { name: /View on GitHub/ })).toHaveAttribute("href", "https://github.com/example/repo/commit/abcdef1234567890");
    await expect(page.getByRole("link", { name: /View on GitHub/ })).toHaveAttribute("rel", /noopener/);
    await expect(approve(page)).toHaveCount(0); // actions are gone, so a second click is impossible

    const posts = api.calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].path).toBe(`/api/proposals/${view.proposal.id}/approve`);
    expect(posts[0].body).toEqual({ confirmBaseSha: "b".repeat(40), password: PASSWORD });
    expect(posts[0].headers["content-type"]).toBe("application/json");
  });

  test("a javascript: commit URL from the API is never made a link", async ({ page }) => {
    const dialogs = failOnDialog(page);
    const api = await mockApi(page, [view]);
    api.on(`POST /api/proposals/${view.proposal.id}/approve`, (r) => r.fulfill(json({ status: "committed", commitSha: "abcdef1234567890", commitUrl: "javascript:alert(1)" })));
    await page.goto(url);
    await page.getByRole("checkbox").check();
    await approve(page).click();
    await page.getByRole("dialog").getByLabel("Password").fill(PASSWORD);
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Published. Commit abcdef1")).toBeVisible();
    await expect(page.getByRole("link", { name: /View on GitHub/ })).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });

  test("stale base: shows the refresh prompt and nothing is reported as published", async ({ page }) => {
    const api = await mockApi(page, [view]);
    api.on(`POST /api/proposals/${view.proposal.id}/approve`, (r) => r.fulfill(json({ error: { code: "stale", message: "moved" } }, 409)));
    await page.goto(url);
    await page.getByRole("checkbox").check();
    await approve(page).click();
    await page.getByRole("dialog").getByLabel("Password").fill(PASSWORD);
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("The site changed since this proposal was made")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ask agent to refresh" })).toHaveAttribute("href", `/console/?chat=content-editor&draft=refresh`);
    await expect(page.getByText(/Published\. Commit/)).toHaveCount(0);
  });

  test("a failed publish (502) leaves Approve available to retry and says nothing was published", async ({ page }) => {
    const api = await mockApi(page, [view]);
    api.on(`POST /api/proposals/${view.proposal.id}/approve`, (r) => r.fulfill(json({ error: { code: "upstream", message: "x" } }, 502)));
    await page.goto(url);
    await page.getByRole("checkbox").check();
    await approve(page).click();
    await page.getByRole("dialog").getByLabel("Password").fill(PASSWORD);
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Nothing was published")).toBeVisible();
    await expect(approve(page)).toHaveAttribute("aria-disabled", "false");
  });

  test("a wrong password keeps the dialog open with an error, focus back in the field, nothing published", async ({ page }) => {
    const api = await mockApi(page, [view]);
    api.on(`POST /api/proposals/${view.proposal.id}/approve`, (r) => r.fulfill(json({ error: { code: "invalid_login", message: "That password didn't match. Nothing was published." } }, 403)));
    await page.goto(url);
    await page.getByRole("checkbox").check();
    await approve(page).click();
    const dialog = page.getByRole("dialog", { name: "Publish this change?" });
    const pw = dialog.getByLabel("Password");
    await pw.fill("wrong");
    await pw.press("Enter");
    await expect(dialog.getByRole("alert")).toHaveText(/didn't match\. Nothing was published/);
    await expect(pw).toBeFocused();
    await expect(pw).toHaveAttribute("aria-invalid", "true");
    await expect(pw).toHaveAccessibleDescription(/didn't match/);
    await expect(page.getByText(/Published\. Commit/)).toHaveCount(0);
    expect(api.calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  test("an empty password is caught in the dialog without a request", async ({ page }) => {
    const api = await mockApi(page, [view]);
    await page.goto(url);
    await page.getByRole("checkbox").check();
    await approve(page).click();
    const dialog = page.getByRole("dialog", { name: "Publish this change?" });
    await dialog.getByRole("button", { name: "Publish" }).click();
    await expect(dialog.getByRole("alert")).toHaveText(/Enter your password/);
    await expect(dialog.getByLabel("Password")).toBeFocused();
    expect(api.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  test("reject asks first, and Escape on that dialog rejects nothing", async ({ page }) => {
    const api = await mockApi(page, [view]);
    api.on(`POST /api/proposals/${view.proposal.id}/reject`, (r) => r.fulfill(json({ status: "rejected" })));
    await page.goto(url);
    const reject = page.getByRole("button", { name: "Reject" });
    await reject.click();
    await expect(page.getByRole("dialog", { name: "Reject this proposal?" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(reject).toBeFocused();
    expect(api.calls.filter((c) => c.method === "POST")).toEqual([]);

    await reject.click();
    await page.getByRole("dialog").getByRole("button", { name: "Reject" }).click();
    await expect(page.getByText("Rejected. Nothing was published.")).toBeVisible();
    expect(api.calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });
});
