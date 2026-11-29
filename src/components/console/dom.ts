// Tiny DOM builder. Children are Nodes or strings; strings become text nodes, so untrusted text can
// never be parsed as HTML (R8.1). Attributes are set with setAttribute, never as markup.
type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (/^on/i.test(k)) throw new Error("event handler attributes are not allowed"); // CSP and R8
    el.setAttribute(k, v === true ? "" : String(v));
  }
  append(el, ...children);
  return el;
}

export function append(el: Element, ...children: Child[]): void {
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(typeof c === "string" ? document.createTextNode(c) : c);
}

export function clear(el: Element): void {
  el.replaceChildren();
}

let uid = 0;
export function nextId(prefix: string): string {
  uid += 1;
  return `${prefix}-${uid}`;
}

/** Route change (2.1): focus the new h1 and update the title. */
export function focusHeading(root: ParentNode, title: string): void {
  document.title = title === "Console" ? "Console · The Solo Journal" : `${title} · Console · The Solo Journal`;
  const h1 = root.querySelector("h1");
  if (h1) { h1.setAttribute("tabindex", "-1"); (h1 as HTMLElement).focus(); }
}

export function setStatus(text: string): void {
  const s = document.getElementById("console-status");
  if (s) s.textContent = text;
}

export function setAlert(text: string): void {
  const a = document.getElementById("console-alert");
  if (a) a.textContent = text;
}
