import { env } from "@updatenight/env/server";
import type { EntryDraft } from "@updatenight/types";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import {
	CATALOG_CATEGORY_NAMES,
	normalizeCategories,
	normalizeTags,
} from "@updatenight/types/taxonomy";
import { z } from "zod";
import { CLAUDE_MODEL_ID, queryObject } from "./claude-query.ts";
import { capturePageImages, extractReadmeImages } from "./images.ts";

const EntryBodySchema = z.object({
	overview: z.string(),
	useCases: z.string(),
	keyFeatures: z.array(z.string()),
	limitations: z.string(),
	gettingStarted: z.string(),
});

const EntryDraftSchema = z.object({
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

const NewsDraftSchema = z.object({
	title: z.string(),
	summary: z.string(),
	sourceUrl: z.string(),
	sourceName: z.string(),
	topics: z.array(z.string()),
	confidence: z.number().min(0).max(1).optional(),
});

// Flat schema, discriminated unions confuse the model and cause schema mismatches.
// All fields optional except contentType; we pick the relevant ones after.
const ClassifiedResultSchema = z.object({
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

const EXTRACT_SYSTEM = `You extract catalog entries from web pages for the Update Night AI dev tool catalog.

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

const CLASSIFY_SYSTEM = `You classify web pages as either "catalog" (a dev tool, library, API, platform, MCP server, or agent skill) or "news" (a blog post, announcement, article, changelog, or tutorial).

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
function taxonomyFields(
	categories: readonly string[],
	tags: readonly string[]
): { categories: string[]; tags: string[] } {
	const normalized = normalizeCategories(categories);
	return {
		categories: normalized.categories,
		tags: normalizeTags([...tags, ...normalized.unmatched]),
	};
}

const EXTRACT_CONCURRENCY = 3;
const EXTRACT_TIMEOUT_MS = 45_000;
const MAX_RETRIES = 3;
const RETRY_BASE_MS = 2000;

async function withTimeout<T>(
	promise: Promise<T>,
	ms: number,
	label: string
): Promise<T> {
	let timer!: ReturnType<typeof setTimeout>;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`Timeout after ${ms}ms: ${label}`)),
			ms
		);
	});
	try {
		return await Promise.race([promise, timeout]);
	} finally {
		clearTimeout(timer);
	}
}

async function withRetry<T>(fn: () => Promise<T>, _label: string): Promise<T> {
	let lastErr: unknown;
	for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
		try {
			return await fn();
		} catch (err) {
			lastErr = err;
			const msg = err instanceof Error ? err.message : String(err);
			const isRateLimit =
				msg.includes("429") ||
				msg.includes("rate limit") ||
				msg.includes("quota") ||
				msg.includes("RESOURCE_EXHAUSTED");
			if (!isRateLimit && attempt > 0) {
				throw err;
			}
			const delay = RETRY_BASE_MS * 2 ** attempt;
			await new Promise((r) => setTimeout(r, delay));
		}
	}
	throw lastErr;
}

const GITHUB_REPO_RE = /^https?:\/\/github\.com\/([^/]+)\/([^/?#]+)/;

function parseRepoData(data: Record<string, unknown>): string[] {
	const parts: string[] = [];
	if (data.full_name) {
		parts.push(`Repository: ${data.full_name}`);
	}
	if (data.description) {
		parts.push(`Description: ${data.description}`);
	}
	if (data.homepage) {
		parts.push(`Homepage: ${data.homepage}`);
	}
	if (Array.isArray(data.topics) && data.topics.length > 0) {
		parts.push(`Topics: ${data.topics.join(", ")}`);
	}
	if (data.language) {
		parts.push(`Language: ${data.language}`);
	}
	if (data.html_url) {
		parts.push(`GitHub URL: ${data.html_url}`);
	}
	const license = data.license as Record<string, unknown> | null;
	if (license?.name) {
		parts.push(`License: ${license.name}`);
	}
	return parts;
}

async function fetchGitHubContent(
	owner: string,
	repo: string
): Promise<{ content: string; readmeMarkdown: string }> {
	const headers = {
		Accept: "application/vnd.github+json",
		Authorization: `token ${env.GITHUB_TOKEN}`,
	};

	const [repoRes, readmeRes] = await Promise.allSettled([
		fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers }),
		fetch(`https://api.github.com/repos/${owner}/${repo}/readme`, { headers }),
	]);

	const parts: string[] = [];

	if (repoRes.status === "fulfilled" && repoRes.value.ok) {
		const data = (await repoRes.value.json()) as Record<string, unknown>;
		parts.push(...parseRepoData(data));
	}

	let readmeMarkdown = "";
	if (readmeRes.status === "fulfilled" && readmeRes.value.ok) {
		const data = (await readmeRes.value.json()) as { content?: string };
		if (data.content) {
			readmeMarkdown = Buffer.from(data.content, "base64").toString("utf8");
			parts.push(`\nREADME:\n${readmeMarkdown.slice(0, 6000)}`);
		}
	}

	return { content: parts.join("\n"), readmeMarkdown };
}

async function fetchPageContent(
	url: string
): Promise<{ rawHtml: string; pageContent: string; readmeMarkdown?: string }> {
	// GitHub repo pages are JS-rendered; use API for rich structured content + README
	const ghMatch = GITHUB_REPO_RE.exec(url);
	if (ghMatch) {
		const [, owner, repo] = ghMatch;
		try {
			const { content: pageContent, readmeMarkdown } = await withTimeout(
				fetchGitHubContent(owner, repo),
				20_000,
				`github-api ${url}`
			);
			return { rawHtml: "", pageContent, readmeMarkdown };
		} catch {
			return { rawHtml: "", pageContent: `URL: ${url}` };
		}
	}

	try {
		const res = await withTimeout(fetch(url), 15_000, `fetch ${url}`);
		const rawHtml = await res.text();
		const pageContent = rawHtml.replace(/<[^>]+>/g, " ").slice(0, 8000);
		return { rawHtml, pageContent };
	} catch {
		return { rawHtml: "", pageContent: `URL: ${url}` };
	}
}

async function fetchHtmlForImages(url: string): Promise<string> {
	try {
		const res = await withTimeout(fetch(url), 12_000, `fetchHtml ${url}`);
		return await res.text();
	} catch {
		return "";
	}
}

async function captureImages(
	homepageUrl: string,
	inputUrl: string,
	inputRawHtml: string,
	readmeMarkdown?: string
): Promise<{ ogImage?: string; screenshots: string[] }> {
	const isGithubInput = GITHUB_REPO_RE.test(inputUrl);
	const isGithubHomepage = GITHUB_REPO_RE.test(homepageUrl);

	// GitHub repo with no external site: use GitHub social preview + README images.
	// GitHub blocks headless browsers so Playwright always fails, skip it entirely.
	if (isGithubInput && isGithubHomepage) {
		const ghMatch = GITHUB_REPO_RE.exec(inputUrl);
		const githubOg = ghMatch
			? `https://opengraph.githubassets.com/1/${ghMatch[1]}/${ghMatch[2]}`
			: undefined;
		const readmeImages =
			readmeMarkdown && ghMatch
				? await extractReadmeImages(
						readmeMarkdown,
						`https://github.com/${ghMatch[1]}/${ghMatch[2]}`
					)
				: [];
		return {
			ogImage: githubOg,
			screenshots: [...(githubOg ? [githubOg] : []), ...readmeImages],
		};
	}

	// GitHub repo with external homepage: screenshot and OG from the real site
	if (isGithubInput && !isGithubHomepage) {
		const html = await fetchHtmlForImages(homepageUrl);
		return capturePageImages(homepageUrl, html).catch(
			(): { ogImage?: string; screenshots: string[] } => ({ screenshots: [] })
		);
	}

	// Non-GitHub: use already-fetched HTML
	return capturePageImages(inputUrl, inputRawHtml).catch(
		(): { ogImage?: string; screenshots: string[] } => ({ screenshots: [] })
	);
}

const EXTRACTION_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

async function getExtractionCache(key: string): Promise<unknown | null> {
	try {
		const { connectMongo, ExtractionCache } = await import("@updatenight/db");
		await connectMongo();
		const hit = await ExtractionCache.findOne({ url: key }).lean();
		if (!hit) {
			return null;
		}
		return (hit as unknown as { result: unknown }).result;
	} catch {
		return null;
	}
}

async function setExtractionCache(
	key: string,
	modelId: string,
	result: unknown
): Promise<void> {
	try {
		const { connectMongo, ExtractionCache } = await import("@updatenight/db");
		await connectMongo();
		await ExtractionCache.findOneAndUpdate(
			{ url: key },
			{
				url: key,
				modelId,
				result,
				expiresAt: new Date(Date.now() + EXTRACTION_CACHE_TTL_MS),
			},
			{ upsert: true }
		);
	} catch {
		// cache write failure is non-fatal
	}
}

export async function extractEntryFromUrl(
	url: string,
	hint?: string,
	forceRefresh = false
): Promise<{ data: EntryDraft; usage: AiUsage }> {
	const MODEL_ID = CLAUDE_MODEL_ID;

	if (!forceRefresh) {
		const cacheKey = `extract:${url}:${MODEL_ID}`;
		const cached = await getExtractionCache(cacheKey);
		if (cached) {
			const hit = cached as { data: EntryDraft; usage: AiUsage };
			return {
				...hit,
				data: {
					...hit.data,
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

	const images = await captureImages(
		object.homepageUrl ?? url,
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
	const homepageUrl = object.homepageUrl ?? url;
	const images = await captureImages(homepageUrl, url, rawHtml, readmeMarkdown);
	const entry = {
		kind: object.kind ?? "tool",
		name,
		slug,
		tagline: object.tagline ?? "",
		description: object.description ?? "",
		homepageUrl,
		repoUrl: object.repoUrl,
		docsUrl: object.docsUrl,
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
	const MODEL_ID = CLAUDE_MODEL_ID;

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
			topics: object.topics ?? [],
			confidence: object.confidence,
		},
		usage: aiUsage,
	};
	await setExtractionCache(`classify:${url}:${MODEL_ID}`, MODEL_ID, newsResult);
	return newsResult;
}

const GITHUB_ORG_RE = /^https?:\/\/github\.com\/([^/]+)/;
const PROTOCOL_RE = /^https?:\/\//;
const URL_PATH_RE = /\/.*$/;

export async function resolveBrandLogo(
	brandWebsite?: string,
	repoUrl?: string
): Promise<string | undefined> {
	// GitHub org avatar takes priority when we have a repo URL
	if (repoUrl) {
		const m = GITHUB_ORG_RE.exec(repoUrl);
		if (m) {
			return `https://github.com/${m[1]}.png`;
		}
	}
	if (!brandWebsite) {
		return;
	}

	// Strip protocol to get domain
	const domain = brandWebsite.replace(PROTOCOL_RE, "").replace(URL_PATH_RE, "");

	// Try favicon.ico first
	for (const path of ["/favicon.ico", "/apple-touch-icon.png"]) {
		try {
			const res = await fetch(`https://${domain}${path}`, { method: "HEAD" });
			if (res.ok) {
				return `https://${domain}${path}`;
			}
		} catch {
			// try next
		}
	}
	return;
}

interface ExtractedBrandData {
	brandName?: string;
	brandWebsite?: string;
	priceEstimate?: string;
}

export async function resolveBrandId(
	brandData: ExtractedBrandData,
	repoUrl?: string
): Promise<string | undefined> {
	if (!brandData.brandName) {
		return;
	}
	const { Brand } = await import("@updatenight/db");
	const brandSlug = brandData.brandName
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	const existing = await Brand.findOne({ slug: brandSlug });
	if (existing) {
		return existing._id.toString();
	}
	const logo = await resolveBrandLogo(brandData.brandWebsite, repoUrl);
	const created = await Brand.create({
		name: brandData.brandName,
		slug: brandSlug,
		website: brandData.brandWebsite,
		logo,
	});
	return created._id.toString();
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
			aiModel: CLAUDE_MODEL_ID,
			aiProcessedAt: new Date(),
		};

		await Entry.findByIdAndUpdate(entryId, { $set: merged });

		const { embedEntry } = await import("./embed.ts");
		await embedEntry({
			_id: entryId,
			kind: entry.kind,
			...merged,
		}).catch((embedErr) => {
			// embedding failure is non-fatal, but must be visible for diagnosis
			const msg =
				embedErr instanceof Error ? embedErr.message : String(embedErr);
			console.error(`[ai] embedEntry ${entryId} failed:`, msg);
		});

		return { ok: true };
	} catch (err) {
		const error = err instanceof Error ? err.message : String(err);
		console.error(`[ai] processEntryById ${entryId} failed:`, error);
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
				topics: object.relatedTech.length
					? object.relatedTech
					: newsItem.topics,
				aiProcessed: true,
				aiModel: CLAUDE_MODEL_ID,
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
