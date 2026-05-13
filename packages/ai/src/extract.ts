import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { env } from "@updatenight/env/server";
import type { EntryDraft } from "@updatenight/types";
import { generateObject } from "ai";
import { z } from "zod";
import { capturePageImages } from "./images.ts";

const EntryDraftSchema = z.object({
	kind: z.enum(["tool", "skill", "mcp"]),
	name: z.string(),
	tagline: z.string(),
	description: z.string(),
	homepageUrl: z.string(),
	repoUrl: z.string().optional(),
	docsUrl: z.string().optional(),
	installSnippet: z.string().optional(),
	categories: z.array(z.string()),
	tags: z.array(z.string()),
	pricing: z.enum(["free", "freemium", "paid", "open-source", "unknown"]),
	pricingNotes: z.string().optional(),
	discountCode: z.string().optional(),
	discountValue: z.string().optional(),
	needsCategoryReview: z.boolean().optional(),
	confidence: z.number().min(0).max(1).optional(),
});

const EXTRACT_SYSTEM = `You extract catalog entries from web pages for the Update Night AI dev tool catalog.

Rules:
- kind: "tool" for libraries/APIs/platforms, "skill" for agent skills, "mcp" for MCP servers
- tagline: 1 sentence, plain English, no em dashes, no hype words (no "AI-powered", "game-changing", "revolutionary")
- description: 2-4 sentences, calm and factual
- installSnippet: exact command from the docs, never invented
- pricing: use "unknown" if unclear
- homepageUrl: canonical URL, no tracking params
- Always return categories from controlled vocab when possible
- confidence: 0-1 float, your certainty about the extraction quality`;

const EXTRACT_CONCURRENCY = 3;

export async function extractEntryFromUrl(url: string): Promise<EntryDraft> {
	const google = createGoogleGenerativeAI({
		apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
	});

	let rawHtml = "";
	let pageContent = "";
	try {
		const res = await fetch(url);
		rawHtml = await res.text();
		pageContent = rawHtml.replace(/<[^>]+>/g, " ").slice(0, 8000);
	} catch {
		pageContent = `URL: ${url}`;
	}

	const [{ object }, images] = await Promise.all([
		generateObject({
			model: google("gemini-3.1-flash-lite"),
			system: EXTRACT_SYSTEM,
			prompt: `Extract a catalog entry from this page.\n\nURL: ${url}\n\nContent:\n${pageContent}`,
			schema: EntryDraftSchema,
		}),
		capturePageImages(url, rawHtml).catch(
			(): { ogImage?: string; screenshot?: string } => ({})
		),
	]);

	const slug = object.name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	return {
		...object,
		slug,
		source: { kind: "manual" },
		sponsored: false,
		featured: false,
		ogImage: images.ogImage,
		screenshots: images.screenshot ? [images.screenshot] : [],
	} as EntryDraft;
}

export async function extractEntriesFromText(
	text: string
): Promise<EntryDraft[]> {
	const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
	const urls = [...new Set(text.match(urlRegex) ?? [])];

	const results: EntryDraft[] = [];
	for (let i = 0; i < urls.length; i += EXTRACT_CONCURRENCY) {
		const batch = urls.slice(i, i + EXTRACT_CONCURRENCY);
		const settled = await Promise.allSettled(batch.map(extractEntryFromUrl));
		for (const r of settled) {
			if (r.status === "fulfilled") {
				results.push(r.value);
			}
		}
	}
	return results;
}
