// S10: Console home. Segmented control (Agents | Proposals) as a radio group; agents filter.
import { h, clear, focusHeading, setStatus } from "./dom.ts";
import { api } from "./api.ts";
import { errorState, skeleton, statusChip } from "./parts.ts";
import { modelLabel, plural, revealHidden } from "./text.ts";

export interface PublicAgent { id: string; name: string; personality: string; description: string; model: string; excerpt: string }
interface ProposalRow { id: string; title: string; agentId: string; status: string; createdAt: number; fileCount: number; flags: string[] }

export async function renderHome(root: HTMLElement, initialTab: "agents" | "proposals"): Promise<void> {
  clear(root);
  const title = h("h1", { class: "c-large-title" }, "Console");
  const panel = h("div", { class: "c-panel" });
  const agentsRadio = h("input", { type: "radio", name: "console-tab", id: "tab-agents", value: "agents", class: "c-seg__input" });
  const propsRadio = h("input", { type: "radio", name: "console-tab", id: "tab-proposals", value: "proposals", class: "c-seg__input" });
  const propsLabel = h("label", { for: "tab-proposals", class: "c-seg__label" }, "Proposals");
  const seg = h("fieldset", { class: "c-seg" }, h("legend", { class: "visually-hidden" }, "Show"),
    agentsRadio, h("label", { for: "tab-agents", class: "c-seg__label" }, "Agents"), propsRadio, propsLabel);
  root.append(title, seg, panel);

  const [agentsRes, propsRes] = await Promise.all([
    api<{ agents: PublicAgent[] }>("/api/agents"),
    api<{ proposals: ProposalRow[] }>("/api/proposals"),
  ]);
  if (!agentsRes.ok) { clear(root); root.append(errorState(agentsRes.error, () => void renderHome(root, initialTab))); focusHeading(root, "Console"); return; }
  const agents = [...agentsRes.data.agents].sort((a, b) => a.name.localeCompare(b.name));
  const names = new Map(agents.map((a) => [a.id, a.name]));
  const pending = propsRes.ok ? propsRes.data.proposals.filter((p) => p.status === "pending").length : 0;
  propsLabel.textContent = pending ? `Proposals (${pending})` : "Proposals";

  const show = (tab: "agents" | "proposals") => {
    clear(panel);
    agentsRadio.checked = tab === "agents"; propsRadio.checked = tab === "proposals";
    history.replaceState(null, "", tab === "proposals" ? "/console/?tab=proposals" : "/console/");
    if (tab === "agents") panel.append(agentsPanel(agents));
    else panel.append(propsRes.ok ? proposalsPanel(propsRes.data.proposals, names, () => show("agents")) : errorState(propsRes.error, () => void renderHome(root, "proposals")));
  };
  agentsRadio.addEventListener("change", () => show("agents"));
  propsRadio.addEventListener("change", () => show("proposals"));
  show(initialTab);
  focusHeading(root, "Console");
}

function agentsPanel(agents: PublicAgent[]): HTMLElement {
  const input = h("input", { type: "search", id: "agent-filter", class: "c-input", autocomplete: "off" });
  const list = h("ul", { class: "c-list", role: "list" });
  const empty = h("div", { class: "c-empty", hidden: true });
  const render = () => {
    const q = input.value.trim().toLowerCase();
    const shown = agents.filter((a) => !q || `${a.name} ${a.id} ${a.personality}`.toLowerCase().includes(q));
    clear(list); clear(empty);
    for (const a of shown) {
      list.append(h("li", {}, h("a", { class: "c-row", href: `/console/?chat=${encodeURIComponent(a.id)}` },
        h("span", { class: "c-row__title" }, a.name),
        h("span", { class: "c-row__sub" }, a.id),
        h("span", { class: "c-chip c-chip--neutral" }, modelLabel(a.model)),
        h("span", { class: "c-row__text" }, a.personality))));
    }
    empty.hidden = shown.length > 0;
    if (!agents.length) empty.append(h("p", {}, "No agents found. Agents are read from the repository when the site is built."));
    else if (!shown.length) {
      const clearBtn = h("button", { type: "button", class: "btn btn--secondary" }, "Clear search");
      clearBtn.addEventListener("click", () => { input.value = ""; render(); input.focus(); });
      empty.append(h("p", {}, `No agents match “${q}”.`), clearBtn);
    }
    if (q) setStatus(plural(shown.length, "agent"));
  };
  input.addEventListener("input", render);
  render();
  return h("div", {}, h("label", { for: "agent-filter", class: "c-label" }, "Find an agent"), input, list, empty);
}

function proposalsPanel(rows: ProposalRow[], names: Map<string, string>, chooseAgent: () => void): HTMLElement {
  if (!rows.length) {
    const btn = h("button", { type: "button", class: "btn btn--primary" }, "Choose an agent");
    btn.addEventListener("click", chooseAgent);
    return h("div", { class: "c-empty" }, h("p", {}, "No proposals yet. When an agent suggests a change, it shows up here."), btn);
  }
  return h("ul", { class: "c-list", role: "list" }, ...rows.map((p) => h("li", {},
    h("a", { class: "c-row", href: `/console/?proposal=${encodeURIComponent(p.id)}` },
      h("span", { class: "c-row__title" }, revealHidden(p.title)),
      h("span", { class: "c-row__sub" }, `${names.get(p.agentId) ?? p.agentId} · ${plural(p.fileCount, "file")} · `,
        h("time", { datetime: new Date(p.createdAt).toISOString() }, new Date(p.createdAt).toLocaleString())),
      statusChip(p.status)))));
}
