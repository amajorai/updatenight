import { createAnthropic } from "@ai-sdk/anthropic";
import { env } from "@updatenight/env/server";
import type { EntryDraft } from "@updatenight/types";
import { generateObject } from "ai";
import { z } from "zod";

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

export async function extractEntryFromUrl(url: string): Promise<EntryDraft> {
	const anthropic = createAnthropic({ apiKey: env.ANTHROPIC_KEY });

	let pageContent = "";
	try {
		const res = await fetch(url);
		pageContent = await res.text();
		pageContent = pageContent.replace(/<[^>]+>/g, " ").slice(0, 8000);
	} catch {
		pageContent = `URL: ${url}`;
	}

	// biome-ignore lint/suspicious/noExplicitAny: @ai-sdk/anthropic@1 returns LanguageModelV1, cast until upgrade
	const extractModel = anthropic("claude-sonnet-4-5") as any;
	const { object } = await generateObject({
		model: extractModel,
		system: EXTRACT_SYSTEM,
		prompt: `Extract a catalog entry from this page.\n\nURL: ${url}\n\nContent:\n${pageContent}`,
		schema: EntryDraftSchema,
	});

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
		screenshots: [],
	} as EntryDraft;
}

export async function extractEntriesFromText(
	text: string
): Promise<EntryDraft[]> {
	const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
	const urls = [...new Set(text.match(urlRegex) ?? [])];
	const results = await Promise.allSettled(
		urls.map((url) => extractEntryFromUrl(url))
	);
	return results
		.filter(
			(r): r is PromiseFulfilledResult<EntryDraft> => r.status === "fulfilled"
		)
		.map((r) => r.value);
}
