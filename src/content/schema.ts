// Content schemas for The Solo Journal. Shared by src/content.config.ts, scripts/build-search-index.mjs
// and unit tests, so it imports only zod. Fields: docs/01-use-case-and-content-strategy.md.
// Ported from knowledge/frontend-engineer/examples/content-schema.mjs.
import { z } from "zod";

export const PILLARS = [
  "offer-pricing",
  "marketing-content",
  "sales-client-experience",
  "cash-flow-finance",
  "systems-time",
  "growing-beyond-solo",
  "ai-automation",
] as const;

const base = {
  title: z.string().min(5).max(90),
  pillar: z.enum(PILLARS),
  summary: z.string().min(20).max(160),
  published: z.coerce.date(),
  updated: z.coerce.date().optional(),
  tags: z.array(z.string().regex(/^[a-z0-9-]+$/)).max(8).default([]),
};

export const articleSchema = z.object({
  ...base,
  type: z.literal("article"),
  reading_minutes: z.number().int().min(1).max(60),
});

export const trainingSchema = z.object({
  ...base,
  type: z.literal("training"),
  lessons: z.array(z.string()).min(1).max(12),
});

export const downloadSchema = z.object({
  ...base,
  type: z.literal("download"),
  // Contract (v1-architecture section 3): files live in Blobs and are served by the session-checked function.
  file: z.string().regex(/^\/api\/download\/[a-z0-9-]+$/, "private files are served by /api/download/<slug>, never from public/"),
  file_type: z.enum(["PDF", "Word", "Excel"]),
  file_size_kb: z.number().int().positive().max(20 * 1024), // streaming functions cap responses at 20 MB
});

export const anySchema = z.discriminatedUnion("type", [articleSchema, trainingSchema, downloadSchema]);

export type ContentData = z.infer<typeof anySchema>;
