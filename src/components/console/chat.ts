// S11: chat with one agent. Streaming reply with Stop; client-driven tool steps; proposal cards.
// Replies are plain text in a pre-wrap bubble (R8.2 allows text or sanitised Markdown; text is the
// smaller attack surface and needs no sanitiser dependency).
import { h, clear, focusHeading, setAlert, setStatus } from "./dom.ts";
import { api, parse, SIGN_IN_URL, type ApiError } from "./api.ts";
import { readSSE } from "./sse-client.ts";
import { proposalCard, errorState, banner, type CardProposal } from "./parts.ts";
import { modelLabel } from "./text.ts";
import type { PublicAgent } from "./home.ts";

const MAX_CHARS = 8000;
const COUNTER_FROM = 7500;
/** Why a tool call failed (server: netlify/functions/_lib/tools.ts ToolErrorReason). */
export type ToolErrorReason = "denied" | "invalid" | "not_found" | "failed";

/** The log line for a failed tool call. Only "denied" talks about protected files. */
export function toolErrorText(name: string, reason: unknown): string {
  switch (reason) {
    case "denied": return `${name}'s change was blocked because it touches a protected file. ${name} can try again.`;
    case "invalid": return `${name}'s request wasn't valid, so nothing was saved. ${name} can try again.`;
    case "not_found": return `${name} asked for a file that doesn't exist.`;
    default: return `${name}'s tool couldn't run right now, so nothing was saved. ${name} can try again.`;
  }
}

/** Fixed text for "Ask agent to refresh" (S12). Never taken from the URL. */
export const REFRESH_DRAFT = "The site changed after you made this proposal. Please update it against the latest version.";

export async function renderChat(root: HTMLElement, agentId: string, draft: "refresh" | null): Promise<void> {
  clear(root);
  const res = await api<{ agents: PublicAgent[] }>("/api/agents");
  if (!res.ok) { root.append(errorState(res.error, () => void renderChat(root, agentId, draft))); focusHeading(root, "Chat"); return; }
  const agent = res.data.agents.find((a) => a.id === agentId);
  if (!agent) {
    root.append(h("h1", {}, "Agent not found"), h("p", {}, "That agent isn't in this build."), h("a", { class: "btn btn--secondary", href: "/console/" }, "Back to Agents"));
    focusHeading(root, "Agent not found");
    return;
  }
  const name = agent.name;
  let conversationId: string | undefined;
  let controller: AbortController | null = null;
  let lastMessage = "";

  const nav = h("header", { class: "c-navbar" },
    h("a", { class: "btn btn--text c-back", href: "/console/" }, "‹ Agents"),
    h("div", {}, h("h1", { class: "c-navbar__title" }, name), h("p", { class: "c-navbar__sub" }, modelLabel(agent.model))));
  const log = h("div", { class: "c-log", role: "log", "aria-live": "polite", "aria-label": `Conversation with ${name}`, tabindex: "0" },
    h("p", { class: "c-intro" }, `Start a conversation with ${name}. Agents can suggest changes, but nothing is published until you approve.`));
  const fieldId = "composer-text";
  const textarea = h("textarea", { id: fieldId, class: "c-input c-composer__text", rows: 2, "aria-describedby": "composer-counter composer-hint" });
  const counter = h("p", { id: "composer-counter", class: "c-composer__counter", "aria-live": "polite" });
  const send = h("button", { type: "submit", class: "btn btn--primary" }, "Send");
  const stop = h("button", { type: "button", class: "btn btn--secondary", hidden: true }, "Stop reply");
  const form = h("form", { class: "c-composer glass-dock", novalidate: true },
    h("label", { for: fieldId, class: "c-label" }, `Message to ${name}`), textarea, counter,
    h("p", { id: "composer-hint", class: "visually-hidden" }, "Press Control or Command plus Enter to send."),
    h("div", { class: "c-composer__actions" }, stop, send));
  root.append(nav, log, form);
  // The composer is a fixed dock: tell the scroll container its height so a focused element is never left under it (2.4.11).
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => document.documentElement.style.setProperty("--composer-h", `${form.offsetHeight}px`)).observe(form);
  }
  if (draft === "refresh") textarea.value = REFRESH_DRAFT;

  const scrollToEnd = () => { log.scrollTop = log.scrollHeight; };
  const tooLong = () => textarea.value.length > MAX_CHARS;
  const updateCounter = () => {
    const n = textarea.value.length;
    counter.textContent = n >= COUNTER_FROM ? `${n.toLocaleString()} of 8,000` : "";
    send.setAttribute("aria-disabled", String(tooLong() || !navigator.onLine));
  };
  textarea.addEventListener("input", updateCounter);
  updateCounter();

  const bubble = (who: "owner" | "agent", text: string) => {
    const body = h("p", { class: "c-bubble__text" }, text);
    const el = h("div", { class: `c-msg c-msg--${who}` },
      h("p", { class: "c-msg__sender" }, who === "owner" ? "You" : name, " · ", h("time", {}, new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))),
      h("div", { class: "c-bubble" }, body));
    log.append(el); scrollToEnd();
    return { el, body };
  };
  const toolLine = (text: string) => { log.append(h("p", { class: "c-toolline" }, text)); scrollToEnd(); };
  const errorInLog = (text: string, retry: boolean) => {
    const btn = retry ? h("button", { type: "button", class: "btn btn--secondary" }, "Try again") : null;
    btn?.addEventListener("click", () => { btn.remove(); void sendMessage(lastMessage, false); });
    log.append(h("div", { class: "c-msg c-msg--error", role: "alert" }, h("p", {}, "⚠ ", text), btn)); scrollToEnd();
  };
  const addCard = async (id: string, seed?: CardProposal) => {
    let p = seed;
    if (!p) {
      const r = await api<{ proposal: CardProposal & { fileCount: number } }>(`/api/proposals/${encodeURIComponent(id)}`);
      if (!r.ok) return;
      p = r.data.proposal;
    }
    log.append(proposalCard(p, name)); scrollToEnd();
  };
  const busy = (on: boolean) => {
    send.hidden = on; stop.hidden = !on;
    textarea.setAttribute("aria-busy", String(on));
  };
  const showError = (err: ApiError, retry: boolean) => {
    if (err.status === 401) { errorInLog("Your session has ended. Sign in again; your draft is kept.", false); log.append(h("a", { class: "btn btn--primary", href: SIGN_IN_URL }, "Sign in")); return; }
    if (err.code === "budget_exhausted") {
      const spend = err.status === 503;
      errorInLog(spend ? "The monthly Claude spend limit is reached. Chat is paused until it resets." : "You've reached today's message limit. It resets tomorrow.", false);
      textarea.disabled = true; send.setAttribute("aria-disabled", "true");
      return;
    }
    if (err.status === 429) return errorInLog("Too many messages. Try again in about a minute.", retry);
    if (err.code === "offline") return errorInLog("You're offline. The Console needs a connection to chat.", false);
    errorInLog(`${err.message}${err.requestId ? ` (Reference ${err.requestId})` : ""}`, retry);
  };

  /** A Continue button in the log; `run` happens on click, once. */
  const continueLine = (text: string, run: () => Promise<void>) => {
    const more = h("button", { type: "button", class: "btn btn--secondary" }, "Continue");
    more.addEventListener("click", () => { more.remove(); void run(); });
    log.append(h("p", { class: "c-toolline" }, text, more)); scrollToEnd();
  };

  /** Steps run from a Continue click, with the same busy state and Stop as a sent message. */
  const continueSteps = async () => {
    controller = new AbortController();
    busy(true);
    try { await runSteps(); }
    catch (e) { if ((e as Error)?.name === "AbortError") { toolLine("Stopped."); setStatus("Stopped."); } }
    finally { busy(false); controller = null; textarea.focus(); }
  };

  /** Client-driven tool loop: one /step per round while the agent keeps using tools. */
  const runSteps = async () => {
    for (let i = 0; i < 10 && conversationId; i++) {
      setStatus(`${name} is drafting a proposal…`);
      toolLine(`${name} is working…`);
      const r = await api<{ stopReason: string; messages: { role: string; text: string; proposalId?: string; isError?: boolean; reason?: string }[]; proposalIds: string[] }>(
        "/api/agents/step", { method: "POST", body: { agentId, conversationId }, signal: controller?.signal });
      if (!r.ok) { showError(r.error, false); return; }
      for (const m of r.data.messages) {
        if (m.role === "assistant") bubble("agent", m.text);
        else if (m.isError) toolLine(toolErrorText(name, m.reason));
        else if (m.proposalId) await addCard(m.proposalId);
      }
      if (r.data.stopReason === "time_limit") {
        // The step hit the 60 s function limit; nothing is lost, the next step picks up from here.
        continueLine(`${name} needs more time. `, continueSteps);
        return;
      }
      if (r.data.stopReason !== "tool_use") {
        if (r.data.stopReason === "tool_round_limit") toolLine(`${name} reached the 10-step limit for this message.`);
        return;
      }
    }
  };

  const sendMessage = async (text: string, showOwner = true) => {
    lastMessage = text;
    if (showOwner) bubble("owner", text);
    setAlert("");
    setStatus("Sent");
    controller = new AbortController();
    busy(true);
    const reply = bubble("agent", "…");
    reply.el.setAttribute("aria-busy", "true");
    reply.body.append(h("span", { class: "visually-hidden" }, ` ${name} is thinking`));
    setStatus(`${name} is thinking…`);
    let text_ = "";
    let needsSteps = false;
    let stopped = false;
    try {
      const res = await fetch("/api/agents/chat", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId, message: text, ...(conversationId ? { conversationId } : {}) }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body || !res.headers.get("content-type")?.startsWith("text/event-stream")) {
        reply.el.remove();
        const p = await parse<unknown>(res);
        if (!p.ok) showError(p.error, true);
        return;
      }
      for await (const ev of readSSE(res.body)) {
        const d = (ev.data ?? {}) as Record<string, unknown>;
        if (ev.event === "meta" && typeof d.conversationId === "string") conversationId = d.conversationId;
        else if (ev.event === "delta" && typeof d.text === "string") {
          if (!text_) { reply.body.textContent = ""; setStatus(`${name} is replying`); }
          text_ += d.text;
          reply.body.textContent = text_;
          scrollToEnd();
        } else if (ev.event === "proposal" && typeof d.id === "string") {
          await addCard(d.id, { id: d.id, title: String(d.title ?? "Proposal"), agentId, fileCount: Number(d.fileCount ?? 0), flags: Array.isArray(d.flags) ? d.flags.map(String) : [], status: String(d.status ?? "pending") });
        } else if (ev.event === "blocked") {
          toolLine(toolErrorText(name, d.reason));
        } else if (ev.event === "done") {
          needsSteps = d.stopReason === "tool_use" && d.canContinue === true;
          setStatus("Reply complete");
        } else if (ev.event === "continue") {
          // pendingTools: Claude asked for tools but the reply ran out of time; /step runs them now.
          if (d.pendingTools === true) needsSteps = true;
          else continueLine(`${name} has more to say. `, () => sendMessage("Please continue.", false));
        } else if (ev.event === "error") {
          errorInLog(text_ ? "The reply stopped early. What came through is above. Try again." : typeof d.message === "string" ? d.message : "Something went wrong. Try again.", true);
        }
        // Unknown events are ignored (R8.6).
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") stopped = true;
      else errorInLog(text_ ? "The reply stopped early. What came through is above. Try again." : "We couldn't reach the server. Try again.", true);
    } finally {
      reply.el.removeAttribute("aria-busy");
      if (!text_ && reply.body.textContent === "…" + ` ${name} is thinking`) reply.el.remove();
      if (stopped) { toolLine("Stopped."); setStatus("Stopped."); }
    }
    try { if (needsSteps && !stopped) await runSteps(); }
    catch (e) { if ((e as Error)?.name === "AbortError") { toolLine("Stopped."); setStatus("Stopped."); } }
    finally { busy(false); controller = null; textarea.focus(); }
  };

  stop.addEventListener("click", () => controller?.abort());
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = textarea.value.trim();
    if (!text || send.getAttribute("aria-disabled") === "true" || controller) {
      if (tooLong()) setAlert("Messages can be up to 8,000 characters. Shorten yours to send.");
      return;
    }
    textarea.value = "";
    updateCounter();
    void sendMessage(text);
    textarea.focus(); // focus stays in the composer after Send (S11)
  });
  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); }
  });
  const offline = () => { if (!navigator.onLine) root.prepend(banner("warning", "You're offline. The Console needs a connection to chat.")); updateCounter(); };
  window.addEventListener("offline", offline);
  window.addEventListener("online", updateCounter);
  focusHeading(root, `Chat with ${name}`);
}
