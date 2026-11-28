// src/content.config.ts: Astro content collections (docs.astro.build/en/guides/content-collections/).
// Invalid front matter fails the build ("Astro will provide a helpful error").
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { articleSchema, trainingSchema, downloadSchema } from "./content-schema.mjs";

const articles = defineCollection({ loader: glob({ pattern: "**/*.md", base: "./src/content/articles" }), schema: articleSchema });
const trainings = defineCollection({ loader: glob({ pattern: "**/*.md", base: "./src/content/trainings" }), schema: trainingSchema });
const downloads = defineCollection({ loader: glob({ pattern: "**/*.md", base: "./src/content/downloads" }), schema: downloadSchema });

export const collections = { articles, trainings, downloads };
