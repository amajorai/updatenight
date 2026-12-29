import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import { normalizeTags } from "@updatenight/types/tags";
import {
	CATALOG_CATEGORY_NAMES,
	normalizeCategories,
} from "@updatenight/types/taxonomy";
import { z } from "zod";

const EntryBodySchema = z.object({
	overview: z.string(),
	useCases: z.string(),
	keyFeatures: z.array(z.string()),
	limitations: z.string(),
	gettingStarted: z.string(),
});

export const EntryDraftSchema = z.object({
	kind: z.enum(CATALOG_ENTRY_KINDS),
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
	priceEstimate: z.string().optional(),
	discountCode: z.string().optional(),
	discountValue: z.string().optional(),
	brandName: z.string().optional(),
	brandWebsite: z.string().optional(),
	body: EntryBodySchema.optional(),
	needsCategoryReview: z.boolean().optional(),
	confidence: z.number().min(0).max(1).optional(),
});

export const NewsDraftSchema = z.object({
	title: z.string(),
	summary: z.string(),
	sourceUrl: z.string(),
	sourceName: z.string(),
	topics: z.array(z.string()),
	confidence: z.number().min(0).max(1).optional(),
});

// Flat schema, discriminated unions confuse the model and cause schema mismatches.
// All fields optional except contentType; we pick the relevant ones after.
export const ClassifiedResultSchema = z.object({
	contentType: z.enum(["catalog", "news"]),
	// catalog fields
	kind: z.enum(CATALOG_ENTRY_KINDS).optional(),
	name: z.string().optional(),
	tagline: z.string().optional(),
	description: z.string().optional(),
	homepageUrl: z.string().optional(),
	repoUrl: z.string().optional(),
	docsUrl: z.string().optional(),
	installSnippet: z.string().optional(),
	categories: z.array(z.string()).optional(),
	tags: z.array(z.string()).optional(),
	pricing: z
		.enum(["free", "freemium", "paid", "open-source", "unknown"])
		.optional(),
	pricingNotes: z.string().optional(),
	// news fields
	title: z.string().optional(),
	summary: z.string().optional(),
	sourceUrl: z.string().optional(),
	sourceName: z.string().optional(),
	topics: z.array(z.string()).optional(),
	// catalog body
	body: EntryBodySchema.optional(),
	// shared
	confidence: z.number().min(0).max(1).optional(),
});

export type NewsDraft = z.infer<typeof NewsDraftSchema> & {
	contentType: "news";
};
export type CatalogDraft = z.infer<typeof EntryDraftSchema> & {
	contentType: "catalog";
};
export interface AiUsage {
	completionTokens: number;
	model: string;
	promptTokens: number;
}

export type ClassifiedDraft =
	| {
			contentType: "catalog";
			data: z.infer<typeof EntryDraftSchema>;
			usage?: AiUsage;
	  }
	| {
			contentType: "news";
			data: z.infer<typeof NewsDraftSchema>;
			usage?: AiUsage;
	  };

export const EXTRACT_SYSTEM = `You extract catalog entries from web pages for the Update Night AI dev tool catalog.

Rules:
- kind: "tool" for libraries/APIs/platforms/apps, "skill" for agent skills, "mcp" for MCP servers, "component-library" for UI component libraries and design systems, "component" for a single UI component
- tagline: 1 sentence, plain English, no em dashes, no hype words (no "AI-powered", "game-changing", "revolutionary")
- description: 2-4 sentences, calm and factual, synthesize from README and description, do NOT leave empty
- installSnippet: exact install/usage command from the README (npm install, pip install, cargo add, etc.), look hard for it
- repoUrl: if content is from a GitHub repo, set this to the GitHub URL
- homepageUrl: prefer the project's own website; fall back to GitHub URL if no separate site
- docsUrl: set if a separate docs site is mentioned (e.g. docs.example.com)
- pricing: "open-source" for MIT/Apache/etc repos; "free" if free hosted; "unknown" if unclear
- categories: 1 to 3 values chosen ONLY from this list: ${CATALOG_CATEGORY_NAMES.join(", ")}
- tags: populate from topics/keywords in the content
- body: ALWAYS populate this, it is required whenever there is a README or description. Only omit if the page has fewer than 3 sentences of content about the tool.
  - overview: 3-5 sentence factual explanation of what the tool is and how it works internally
  - useCases: who uses it and when, specific job roles, workflows, or problem scenarios it solves
  - keyFeatures: 3-7 specific capabilities as short bullet strings (no hype, concrete facts only)
  - limitations: honest constraints, known gotchas, or what the tool does NOT handle well
  - gettingStarted: the first concrete steps beyond installation, key config, concepts, or a minimal example
- brandName: the company or organization behind the tool (e.g. "Vercel", "Anthropic"). Use the legal/brand name. Omit if it's a solo open-source project with no company.
- brandWebsite: the brand's main website domain (e.g. "vercel.com"). Omit if no clear company.
- priceEstimate: a specific price point if clearly stated (e.g. "$10/mo", "From $29/month", "Free up to 1M tokens/month"). This is distinct from pricingNotes, only set if there's an explicit price.
- confidence: 0-1 float, your certainty about the extraction quality`;

export const CLASSIFY_SYSTEM = `You classify web pages as either "catalog" (a dev tool, library, API, platform, MCP server, or agent skill) or "news" (a blog post, announcement, article, changelog, or tutorial).

If "catalog": extract the tool as a structured catalog entry.
If "news": extract the news article metadata.

Rules for catalog entries:
- kind: "tool" for libraries/APIs/platforms/apps, "skill" for agent skills, "mcp" for MCP servers, "component-library" for UI component libraries and design systems, "component" for a single UI component
- tagline: 1 sentence, plain English, no hype words
- description: 2-4 sentences, factual, do NOT leave empty
- installSnippet: exact install command from the content if present
- repoUrl: set to GitHub URL if content is from a GitHub repo
- homepageUrl: project's own site; fall back to GitHub URL if none
- docsUrl: set if a separate docs site is mentioned
- pricing: "open-source" for MIT/Apache repos; "unknown" if unclear
- categories: 1 to 3 values chosen ONLY from this list: ${CATALOG_CATEGORY_NAMES.join(", ")}
- tags: always populate from topics/keywords
- body: ALWAYS populate this, required when there is meaningful content. Only omit if fewer than 3 sentences exist about the tool.
  - overview: 3-5 sentence factual explanation of what the tool is and how it works
  - useCases: who uses it and when, specific job roles, workflows, or problem scenarios
  - keyFeatures: 3-7 specific capabilities as short bullet strings (concrete facts only)
  - limitations: honest constraints or what the tool does NOT handle well
  - gettingStarted: first concrete steps beyond installation
- confidence: 0-1 float

Rules for news:
- title: the article title
- summary: 2-3 sentences summarizing the article
- sourceUrl: the canonical article URL
- sourceName: the publication or site name
- topics: 1-5 topic tags
- confidence: 0-1 float`;

/**
 * Categories restricted to the fixed taxonomy; free-text values that do
 * not map onto it are kept as tags.
 */
export function taxonomyFields(
	categories: readonly string[],
	tags: readonly string[]
): { categories: string[]; tags: string[] } {
	const normalized = normalizeCategories(categories);
	return {
		categories: normalized.categories,
		tags: normalizeTags([...tags, ...normalized.unmatched]),
	};
}
