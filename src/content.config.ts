// Astro content collections (https://docs.astro.build/en/guides/content-collections/).
// Invalid front matter fails the build.
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { articleSchema, trainingSchema, downloadSchema } from "./content/schema.ts";

const articles = defineCollection({ loader: glob({ pattern: "**/*.md", base: "./src/content/articles" }), schema: articleSchema });
const trainings = defineCollection({ loader: glob({ pattern: "**/*.md", base: "./src/content/trainings" }), schema: trainingSchema });
const downloads = defineCollection({ loader: glob({ pattern: "**/*.md", base: "./src/content/downloads" }), schema: downloadSchema });

export const collections = { articles, trainings, downloads };
