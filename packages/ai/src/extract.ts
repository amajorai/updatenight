import type { EntryDraft } from "@updatenight/types";
import {
	linkFromAnswer,
	repoLinkFromAnswer,
} from "@updatenight/types/canonical-url";
import { normalizeNewsTopics } from "@updatenight/types/tags";
import { z } from "zod";
import { aiModelId, CLAUDE_MODEL_ID, queryObject } from "./claude-query.ts";
import { type ExtractedBrandData, resolveBrandId } from "./extract-brand.ts";
import {
	captureImages,
	fetchPageContent,
	getExtractionCache,
	setExtractionCache,
	withRetry,
	withTimeout,
} from "./extract-fetch.ts";
import {
	type AiUsage,
	CLASSIFY_SYSTEM,
	type ClassifiedDraft,
	ClassifiedResultSchema,
	EntryDraftSchema,
	EXTRACT_SYSTEM,
	taxonomyFields,
} from "./extract-schemas.ts";

export { resolveBrandId, resolveBrandLogo } from "./extract-brand.ts";
export type {
	AiUsage,
	CatalogDraft,
	ClassifiedDraft,
	NewsDraft,
} from "./extract-schemas.ts";

const EXTRACT_CONCURRENCY = 3;
const EXTRACT_TIMEOUT_MS = 45_000;

/** The links of an answer without the notes a model writes behind them. */
function answerLinks(
	answer: { docsUrl?: string; homepageUrl?: string; repoUrl?: string },
	pageUrl: string
) {
	return {
		docsUrl: linkFromAnswer(answer.docsUrl),
		homepageUrl: linkFromAnswer(answer.homepageUrl) ?? pageUrl,
		repoUrl: repoLinkFromAnswer(answer.repoUrl),
	};
}

export async function extractEntryFromUrl(
	url: string,
	hint?: string,
	forceRefresh = false
): Promise<{ data: EntryDraft; usage: AiUsage }> {
	const MODEL_ID = aiModelId(CLAUDE_MODEL_ID);

	if (!forceRefresh) {
		const cacheKey = `extract:${url}:${MODEL_ID}`;
		const cached = await getExtractionCache(cacheKey);
		if (cached) {
			const hit = cached as { data: EntryDraft; usage: AiUsage };
			return {
				...hit,
				data: {
					...hit.data,
					...answerLinks(hit.data, url),
					...taxonomyFields(hit.data.categories ?? [], hit.data.tags ?? []),
				},
			};
		}
	}

	const { rawHtml, pageContent, readmeMarkdown } = await fetchPageContent(url);
	const hintSection = hint ? `\n\nSource hint: ${hint}` : "";

	// Run AI first so we know the canonical homepageUrl for image capture
	const { object, usage } = await withRetry(
		() =>
			withTimeout(
				queryObject(
					`Extract a catalog entry from this page.\n\nURL: ${url}${hintSection}\n\nContent:\n${pageContent}`,
					EXTRACT_SYSTEM,
					EntryDraftSchema,
					EXTRACT_TIMEOUT_MS
				),
				EXTRACT_TIMEOUT_MS,
				`queryObject ${url}`
			),
		url
	);

	const links = answerLinks(object, url);
	const images = await captureImages(
		links.homepageUrl,
		url,
		rawHtml,
		readmeMarkdown
	);

	const slug = object.name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	const result = {
		data: {
			...object,
			...links,
			...taxonomyFields(object.categories, object.tags),
			slug,
			source: { kind: "manual" },
			sponsored: false,
			featured: false,
			ogImage: images.ogImage,
			screenshots: images.screenshots,
			body: object.body,
		} as EntryDraft,
		usage: {
			promptTokens: usage.inputTokens ?? 0,
			completionTokens: usage.outputTokens ?? 0,
			model: MODEL_ID,
		},
	};
	await setExtractionCache(`extract:${url}:${MODEL_ID}`, MODEL_ID, result);
	return result;
}

async function buildCatalogResult(
	object: z.infer<typeof ClassifiedResultSchema>,
	url: string,
	rawHtml: string,
	aiUsage: AiUsage,
	readmeMarkdown?: string
): Promise<ClassifiedDraft> {
	const name = object.name ?? url;
	const slug = name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	const links = answerLinks(object, url);
	const images = await captureImages(
		links.homepageUrl,
		url,
		rawHtml,
		readmeMarkdown
	);
	const entry = {
		kind: object.kind ?? "tool",
		name,
		slug,
		tagline: object.tagline ?? "",
		description: object.description ?? "",
		...links,
		installSnippet: object.installSnippet,
		...taxonomyFields(object.categories ?? [], object.tags ?? []),
		pricing: object.pricing ?? "unknown",
		pricingNotes: object.pricingNotes,
		body: object.body,
		confidence: object.confidence,
		source: { kind: "manual" as const },
		sponsored: false,
		featured: false,
		ogImage: images.ogImage,
		screenshots: images.screenshots,
	} as EntryDraft;
	return { contentType: "catalog", data: entry, usage: aiUsage };
}

export async function classifyAndExtractUrl(
	url: string,
	sourceKind: "github" | "discord" | "telegram" | "url" | "text-paste",
	hint?: string,
	forceRefresh = false
): Promise<ClassifiedDraft> {
	const MODEL_ID = aiModelId(CLAUDE_MODEL_ID);

	// GitHub stars are always catalog tools, skip classification
	if (sourceKind === "github") {
		const { data: entry, usage } = await extractEntryFromUrl(
			url,
			hint,
			forceRefresh
		);
		return { contentType: "catalog", data: entry, usage };
	}

	if (!forceRefresh) {
		const cacheKey = `classify:${url}:${MODEL_ID}`;
		const cached = await getExtractionCache(cacheKey);
		if (cached) {
			return cached as ClassifiedDraft;
		}
	}

	const { rawHtml, pageContent, readmeMarkdown } = await fetchPageContent(url);

	const { object, usage } = await withRetry(
		() =>
			withTimeout(
				queryObject(
					`Classify and extract this page.\n\nURL: ${url}\n\nContent:\n${pageContent}`,
					CLASSIFY_SYSTEM,
					ClassifiedResultSchema,
					EXTRACT_TIMEOUT_MS
				),
				EXTRACT_TIMEOUT_MS,
				`classifyAndExtract ${url}`
			),
		url
	);

	const aiUsage: AiUsage = {
		promptTokens: usage.inputTokens ?? 0,
		completionTokens: usage.outputTokens ?? 0,
		model: MODEL_ID,
	};

	if (object.contentType === "catalog") {
		const catalogResult = await buildCatalogResult(
			object,
			url,
			rawHtml,
			aiUsage,
			readmeMarkdown
		);
		await setExtractionCache(
			`classify:${url}:${MODEL_ID}`,
			MODEL_ID,
			catalogResult
		);
		return catalogResult;
	}

	const newsResult: ClassifiedDraft = {
		contentType: "news",
		data: {
			title: object.title ?? url,
			summary: object.summary ?? "",
			sourceUrl: object.sourceUrl ?? url,
			sourceName: object.sourceName ?? "",
			topics: normalizeNewsTopics(object.topics ?? []),
			confidence: object.confidence,
		},
		usage: aiUsage,
	};
	await setExtractionCache(`classify:${url}:${MODEL_ID}`, MODEL_ID, newsResult);
	return newsResult;
}

type IndexedEntry = Parameters<typeof import("./embed.ts").embedEntry>[0];

/** Puts an entry into the search index. A failure is logged, never thrown. */
async function indexEntry(entry: IndexedEntry): Promise<void> {
	try {
		const { embedEntry } = await import("./embed.ts");
		await embedEntry(entry);
	} catch (embedErr) {
		// embedding failure is non-fatal, but must be visible for diagnosis
		const msg = embedErr instanceof Error ? embedErr.message : String(embedErr);
		console.error(`[ai] embedEntry ${entry._id} failed:`, msg);
	}
}

/** Without the AI step a public entry is still found by what it says now. */
async function indexUnprocessed(
	entry: IndexedEntry & { status?: string }
): Promise<void> {
	if (entry.status === "published") {
		await indexEntry(entry);
	}
}

export async function processEntryById(
	entryId: string
): Promise<{ ok: boolean; error?: string }> {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();

	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const entry = (await Entry.findById(entryId).lean()) as any;
	if (!entry) {
		return { ok: false, error: "Entry not found" };
	}

	try {
		const { data } = await extractEntryFromUrl(entry.homepageUrl);
		const rawData = data as typeof data & ExtractedBrandData;
		const brandId = await resolveBrandId(rawData, data.repoUrl);

		const merged = {
			name: data.name || entry.name,
			tagline: data.tagline || entry.tagline,
			description: data.description || entry.description,
			homepageUrl: data.homepageUrl || entry.homepageUrl,
			repoUrl: data.repoUrl || entry.repoUrl,
			docsUrl: data.docsUrl || entry.docsUrl,
			installSnippet: data.installSnippet || entry.installSnippet,
			categories: data.categories?.length ? data.categories : entry.categories,
			tags: data.tags?.length ? data.tags : entry.tags,
			pricing: data.pricing === "unknown" ? entry.pricing : data.pricing,
			pricingNotes: data.pricingNotes || entry.pricingNotes,
			priceEstimate: rawData.priceEstimate || entry.priceEstimate,
			body: data.body ?? entry.body,
			ogImage: data.ogImage || entry.ogImage,
			screenshots: data.screenshots?.length
				? data.screenshots
				: entry.screenshots,
			...(brandId ? { brandId } : {}),
			aiProcessed: true,
			aiModel: aiModelId(CLAUDE_MODEL_ID),
			aiProcessedAt: new Date(),
		};

		await Entry.findByIdAndUpdate(entryId, { $set: merged });

		await indexEntry({ _id: entryId, kind: entry.kind, ...merged });
		return { ok: true };
	} catch (err) {
		const error = err instanceof Error ? err.message : String(err);
		console.error(`[ai] processEntryById ${entryId} failed:`, error);
		await indexUnprocessed({ ...entry, _id: entryId });
		return { ok: false, error };
	}
}

const NEWS_PROCESS_SYSTEM = `You are an analyst for the Update Night newsletter, which covers AI tools and developer news for a technical audience.

Given a news article, extract structured metadata that helps readers quickly understand what happened and what it means.

Rules:
- title: clean, factual title, no clickbait, no em dashes
- summary: 2-3 sentences covering who/what/when, factual, no hype
- whyItMatters: 1-2 sentences on why this is significant specifically for AI builders, developers, or the open-source ecosystem
- impact: 1-2 sentences on concrete changes, pricing, API behavior, workflows, ecosystem shifts
- sentiment: "positive" (good news for devs), "negative" (bad news, deprecations, restrictions), "controversial" (mixed reactions), "neutral" (purely informational)
- category: pick the best fit: "launch" (new product/feature), "research" (paper/model release), "acquisition" (M&A), "update" (version/feature update), "deprecation" (sunset/removal), "funding" (investment round), "community" (open-source, governance), "other"
- keyTakeaways: 2-4 bullet strings, each starting with a verb, max 15 words each, what should the reader remember
- tweetableInsight: one punchy sentence (max 220 chars) capturing the most shareable insight, no hashtags
- relatedTech: list of specific tools, models, frameworks, or companies mentioned (e.g. ["Claude", "LangChain", "Anthropic"])`;

const NewsDraftProcessSchema = z.object({
	title: z.string(),
	summary: z.string(),
	whyItMatters: z.string(),
	impact: z.string(),
	sentiment: z.enum(["positive", "neutral", "negative", "controversial"]),
	category: z.enum([
		"launch",
		"research",
		"acquisition",
		"update",
		"deprecation",
		"funding",
		"community",
		"other",
	]),
	keyTakeaways: z.array(z.string()),
	tweetableInsight: z.string(),
	relatedTech: z.array(z.string()),
});

export async function processNewsById(
	newsId: string
): Promise<{ ok: boolean; error?: string }> {
	const { connectMongo, News } = await import("@updatenight/db");
	await connectMongo();

	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const newsItem = (await News.findById(newsId).lean()) as any;
	if (!newsItem) {
		return { ok: false, error: "News item not found" };
	}

	try {
		// Fetch full article content for richer analysis
		const { pageContent } = await fetchPageContent(newsItem.sourceUrl);

		const context = [
			`Title: ${newsItem.title}`,
			`Source: ${newsItem.sourceName}`,
			`Summary: ${newsItem.summary}`,
			pageContent ? `\nArticle content:\n${pageContent}` : "",
		]
			.filter(Boolean)
			.join("\n");

		const { object } = await withRetry(
			() =>
				withTimeout(
					queryObject(
						`Analyze this news item for the Update Night AI newsletter.\n\nURL: ${newsItem.sourceUrl}\n\n${context}`,
						NEWS_PROCESS_SYSTEM,
						NewsDraftProcessSchema,
						EXTRACT_TIMEOUT_MS
					),
					EXTRACT_TIMEOUT_MS,
					`processNews ${newsItem.sourceUrl}`
				),
			newsItem.sourceUrl
		);

		await News.findByIdAndUpdate(newsId, {
			$set: {
				title: object.title || newsItem.title,
				summary: object.summary || newsItem.summary,
				whyItMatters: object.whyItMatters,
				impact: object.impact,
				sentiment: object.sentiment,
				category: object.category,
				keyTakeaways: object.keyTakeaways,
				tweetableInsight: object.tweetableInsight,
				relatedTech: object.relatedTech,
				topics: normalizeNewsTopics(
					object.relatedTech.length ? object.relatedTech : newsItem.topics
				),
				aiProcessed: true,
				aiModel: aiModelId(CLAUDE_MODEL_ID),
				aiProcessedAt: new Date(),
			},
		});

		return { ok: true };
	} catch (err) {
		const error = err instanceof Error ? err.message : String(err);
		console.error(`[ai] processNewsById ${newsId} failed:`, error);
		return { ok: false, error };
	}
}

export async function extractEntriesFromText(
	text: string
): Promise<EntryDraft[]> {
	const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
	const urls = [...new Set(text.match(urlRegex) ?? [])];

	const results: EntryDraft[] = [];
	for (let i = 0; i < urls.length; i += EXTRACT_CONCURRENCY) {
		const batch = urls.slice(i, i + EXTRACT_CONCURRENCY);
		const settled = await Promise.allSettled(
			batch.map((url) => extractEntryFromUrl(url))
		);
		for (const r of settled) {
			if (r.status === "fulfilled") {
				results.push(r.value.data);
			}
		}
	}
	return results;
}
