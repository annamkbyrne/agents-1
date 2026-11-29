// Labels and small pure helpers shared by pages and tests. No Astro or DOM imports.
import type { ContentData } from "../content/schema.ts";

export type Pillar = ContentData["pillar"];
export type ItemType = ContentData["type"];

/** Client-facing topic words (flows doc section 1). Same label everywhere. */
export const PILLAR_LABELS: Record<Pillar, string> = {
  "offer-pricing": "Pricing",
  "marketing-content": "Marketing",
  "sales-client-experience": "Sales",
  "cash-flow-finance": "Cash flow",
  "systems-time": "Systems and time",
  "growing-beyond-solo": "Hiring and delegating",
  "ai-automation": "AI and automation",
};

export const TYPE_LABELS: Record<ItemType, { singular: string; plural: string }> = {
  article: { singular: "Article", plural: "Articles" },
  training: { singular: "Training", plural: "Trainings" },
  download: { singular: "Download", plural: "Downloads" },
};

/** Route segment per type. Members-only pages all live under /library. */
export const TYPE_ROUTES: Record<ItemType, string> = {
  article: "articles",
  training: "trainings",
  download: "downloads",
};

export function itemHref(type: ItemType, slug: string): string {
  return `/library/${TYPE_ROUTES[type]}/${slug}/`;
}

export function pluralise(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export interface MetaSource {
  type: ItemType;
  reading_minutes?: number;
  lessons?: string[];
  file_type?: string;
  file_size_kb?: number;
}

export function formatSize(kb: number): string {
  return kb >= 1024 ? `${(kb / 1024).toFixed(1).replace(/\.0$/, "")} MB` : `${kb} KB`;
}

/** "6 min read", "6 lessons", "Excel, 48 KB" (flows doc S3). */
export function itemMeta(d: MetaSource): string {
  if (d.type === "article") return `${d.reading_minutes ?? 1} min read`;
  if (d.type === "training") return pluralise(d.lessons?.length ?? 0, "lesson", "lessons");
  return `${d.file_type ?? "File"}, ${formatSize(d.file_size_kb ?? 0)}`;
}

/** Fixed locale and UTC so the static build is the same on every machine. */
export function formatDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Newest first. */
export function byNewest<T extends { data: { published: Date } }>(a: T, b: T): number {
  return b.data.published.getTime() - a.data.published.getTime();
}

/** Lessons are stored as slugs ("lesson-1-name-your-result"); show "Name your result". */
export function lessonTitle(slug: string): string {
  const words = slug.replace(/^lesson-\d+-/, "").replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
