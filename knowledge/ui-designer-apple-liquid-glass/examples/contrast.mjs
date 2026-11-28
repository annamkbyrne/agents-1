// WCAG 2.x contrast ratio, including text on translucent glass composited over the worst-case
// background that can scroll underneath (HIG Materials: legibility over glass).
export function parseColor(s) {
  s = s.trim();
  let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) { const n = parseInt(m[1], 16); return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: 1 }; }
  m = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(s);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  throw new Error(`unsupported colour ${s}`);
}
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = ({ r, g, b }) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
/** Alpha-composite `top` over opaque `bottom`. */
export function over(top, bottom) {
  const mix = (t, b) => Math.round(t * top.a + b * (1 - top.a));
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
}
/** Worst contrast of `text` on `glass` over any of `backdrops`. */
export const worstOnGlass = (text, glass, backdrops) => Math.min(...backdrops.map((bg) => contrast(text, over(glass, bg))));

/** Reads custom properties from the :root block(s) of tokens.css for a given mode. */
export function readTokens(css, mode = "light") {
  const blocks = {
    light: /^:root\s*{([\s\S]*?)^}/m,
    dark: /@media \(prefers-color-scheme: dark\) {\s*:root {([\s\S]*?)}\s*}/,
  };
  const out = {};
  const grab = (body) => { for (const [, k, v] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[k] = v.trim(); };
  grab(blocks.light.exec(css)[1]);
  if (mode === "dark") grab(blocks.dark.exec(css)[1]);
  return out;
}
