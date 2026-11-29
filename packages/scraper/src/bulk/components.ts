/**
 * Bulk stages for component libraries:
 *
 * - `components`: discovery without AI for every library (registry,
 *   sitemap, HTML index, GitHub tree), after linking component entries
 *   that have no library yet.
 * - `components-ai`: for libraries where discovery found nothing, a Claude
 *   call on the subscription pool lists the component pages linked from
 *   the docs page. Runs on the operator machine only, never in production.
 * - `github-watch`: head commit of every entry with a GitHub repository.
 */
import { z } from "zod";
import {
	type DiscoveredComponent,
	type DiscoveryNetwork,
	defaultDiscoveryNetwork,
	enrichComponents,
	isOnLibrarySite,
} from "../component-libraries/discover.ts";
import {
	type GithubWatchStats,
	runGithubWatch,
} from "../component-libraries/github-watch.ts";
import {
	isSkippedComponentSlug,
	toComponentSlug,
} from "../component-libraries/names.ts";
import { stripDashes } from "../component-libraries/rules.ts";
import {
	type DiscoveryRunResult,
	runComponentDiscovery,
	syncOneLibrary,
} from "../component-libraries/run.ts";
import {
	type LegacyLinkResult,
	LIBRARY_FIELDS,
	type LibraryRow,
	linkLegacyComponents,
	syncLibraryComponents,
} from "../component-libraries/sync.ts";
import { MAX_COMPONENTS_PER_LIBRARY } from "../component-libraries.ts";
import { errorText, type PipelineDeps, StageLimitError } from "./deps.ts";
import { decodeEntities, htmlToText } from "./page-text.ts";
import { runPool } from "./run-pool.ts";

const AI_TIMEOUT_MS = 180_000;
const AI_DEFAULT_CONCURRENCY = 2;
const AI_PAGE_TEXT_CHARS = 6000;
const AI_MAX_LINKS = 400;
const AI_NOTE_RE = /(^|; )ai: /;
const ANCHOR_RE =
	/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
const TAG_RE = /<[^>]+>/g;
const SPACE_RE = /\s+/g;
const TRAILING_SLASHES_RE = /\/+$/;

export function componentNetwork(): DiscoveryNetwork {
	return defaultDiscoveryNetwork(process.env.GITHUB_TOKEN || undefined);
}

export interface ComponentsStageResult {
	discovery: DiscoveryRunResult;
	legacy: LegacyLinkResult;
}

/** Stage `components`: link old component entries, then discover every library. */
export async function runComponentsStage(
	deps: PipelineDeps,
	options: { library?: string; limit?: number; onlyMissing?: boolean },
	network: DiscoveryNetwork = componentNetwork()
): Promise<ComponentsStageResult> {
	await deps.connect();
	const { Entry } = deps.models;
	const legacy = await linkLegacyComponents(Entry);
	deps.log(
		`components: linked ${legacy.linked.length} of ${legacy.total} component entries without a library (${legacy.duplicates.length} duplicates, ${legacy.ambiguousOrNoMatch.length} no match)`
	);
	const discovery = await runComponentDiscovery(Entry, network, {
		librarySlug: options.library,
		limit: options.limit,
		log: deps.log,
		now: deps.now,
		onlyMissing: options.onlyMissing,
		ref: "bulk-components",
	});
	return { discovery, legacy };
}

export interface PageLink {
	text: string;
	url: string;
}

/** Same-site links of a page with their text, without query or fragment. */
export function sameSiteLinks(
	html: string,
	pageUrl: string,
	onSite: (url: string) => boolean
): PageLink[] {
	const base = new URL(pageUrl);
	const links = new Map<string, PageLink>();
	for (const match of html.matchAll(ANCHOR_RE)) {
		const href = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
		let url: URL;
		try {
			url = new URL(href, base);
		} catch {
			continue;
		}
		if (url.protocol !== "https:" || !onSite(url.href)) {
			continue;
		}
		url.search = "";
		url.hash = "";
		const text = decodeEntities(
			(match[4] ?? "").replace(TAG_RE, " ").replace(SPACE_RE, " ").trim()
		).slice(0, 80);
		if (!links.has(url.href) && url.pathname !== "/") {
			links.set(url.href, { text, url: url.href });
		}
		if (links.size >= AI_MAX_LINKS) {
			break;
		}
	}
	return [...links.values()];
}

export const ComponentListSchema = z.object({
	components: z
		.array(z.object({ name: z.string().catch(""), url: z.string().catch("") }))
		.catch([]),
});

export const COMPONENTS_AI_SYSTEM = `You read the docs site of one UI component library and list the individual UI components it documents (a button, a dialog, an animated card), one item per component page.

Rules:
- Only list links from the given link list, with the URL exactly as given. Never invent a URL.
- Leave out docs pages that are not one component: installation, getting started, theming, changelog, templates, pricing, blog, showcase, and category overview pages.
- name: the component name as the library writes it, short, no library name in front.
- When the page lists no individual components, answer with an empty list.
- Answer with JSON only: {"components":[{"name":"Button","url":"https://..."}]}`;

export function buildComponentsAiPrompt(
	library: LibraryRow,
	pages: Array<{ text: string; url: string }>,
	links: PageLink[]
): string {
	return [
		`Library: ${library.name}`,
		`Pages read: ${pages.map((page) => page.url).join(", ")}`,
		"<links>",
		JSON.stringify(links),
		"</links>",
		"<page_text>",
		pages
			.map((page) => page.text)
			.join("\n\n")
			.slice(0, AI_PAGE_TEXT_CHARS),
		"</page_text>",
	].join("\n");
}

/** Turns the model answer into components, keeping only listed links. */
export function componentsFromAnswer(
	answer: z.infer<typeof ComponentListSchema>,
	links: readonly PageLink[]
): DiscoveredComponent[] {
	const allowed = new Set(links.map((link) => link.url));
	const found = new Map<string, DiscoveredComponent>();
	for (const item of answer.components) {
		let url: URL;
		try {
			url = new URL(item.url);
		} catch {
			continue;
		}
		url.search = "";
		url.hash = "";
		if (!allowed.has(url.href)) {
			continue;
		}
		const last =
			url.pathname.replace(TRAILING_SLASHES_RE, "").split("/").at(-1) ?? "";
		let slug: string | undefined;
		try {
			slug =
				toComponentSlug(decodeURIComponent(last)) ?? toComponentSlug(item.name);
		} catch {
			slug = toComponentSlug(item.name);
		}
		if (!slug || isSkippedComponentSlug(slug) || found.has(slug)) {
			continue;
		}
		const name = stripDashes(item.name.trim()).slice(0, 120);
		found.set(slug, {
			block: false,
			docsUrl: url.href,
			name: name || slug,
			slug,
		});
		if (found.size >= MAX_COMPONENTS_PER_LIBRARY) {
			break;
		}
	}
	return [...found.values()];
}

function aiPageUrls(library: LibraryRow): string[] {
	const urls: string[] = [];
	for (const value of [library.docsUrl, library.homepageUrl]) {
		if (!value) {
			continue;
		}
		try {
			const url = new URL(value);
			if (url.protocol === "https:" && url.hostname !== "github.com") {
				urls.push(url.href);
			}
		} catch {
			// not a URL
		}
	}
	return [...new Set(urls)];
}

/** Reads the docs pages of a library and collects their same-site links. */
async function readAiPages(
	library: LibraryRow,
	pageUrls: readonly string[],
	network: DiscoveryNetwork
): Promise<{
	links: Map<string, PageLink>;
	pages: Array<{ text: string; url: string }>;
}> {
	const pages: Array<{ text: string; url: string }> = [];
	const links = new Map<string, PageLink>();
	const onSite = (url: string) => isOnLibrarySite(library, url);
	for (const pageUrl of pageUrls) {
		try {
			const page = await network.fetchHtml(pageUrl);
			pages.push({
				text: htmlToText(page.html, AI_PAGE_TEXT_CHARS),
				url: page.url,
			});
			for (const link of sameSiteLinks(page.html, page.url, onSite)) {
				if (!links.has(link.url) && links.size < AI_MAX_LINKS) {
					links.set(link.url, link);
				}
			}
		} catch {
			// try the next page
		}
	}
	return { links, pages };
}

async function setLibraryNote(
	deps: PipelineDeps,
	library: LibraryRow,
	note: string
): Promise<void> {
	const current = (
		(await deps.models.Entry.findById(library._id)
			.select("componentSyncNote")
			.lean()) as {
			componentSyncNote?: string;
		} | null
	)?.componentSyncNote;
	const merged = [current, `ai: ${note}`]
		.filter(Boolean)
		.join("; ")
		.slice(0, 1000);
	await deps.models.Entry.updateOne(
		{ _id: library._id },
		{ $set: { componentSyncNote: merged } }
	);
}

/**
 * Stage `components-ai`: libraries where discovery found nothing and the AI
 * has not been asked yet. Same Claude subscription pool, account rotation
 * and limit handling as `bulk extract`; never an API key.
 */
export async function runComponentsAi(
	deps: PipelineDeps,
	options: { concurrency?: number; limit?: number },
	network: DiscoveryNetwork = componentNetwork()
): Promise<Record<string, number>> {
	deps.ai.requireLogin();
	await deps.connect();
	const { Entry } = deps.models;
	let query = Entry.find({
		kind: "component-library",
		status: { $ne: "archived" },
		componentSource: "none",
		componentSyncNote: { $not: AI_NOTE_RE },
	})
		.select(LIBRARY_FIELDS)
		.sort({ componentSyncedAt: 1, _id: 1 });
	if (options.limit) {
		query = query.limit(options.limit);
	}
	const libraries: LibraryRow[] = await query.lean();
	const stats = {
		items: libraries.length,
		calls: 0,
		withComponents: 0,
		components: 0,
		none: 0,
		errors: 0,
		seconds: 0,
	};
	const started = Date.now();
	deps.log(`components-ai: ${libraries.length} libraries`);

	const one = async (library: LibraryRow) => {
		const pageUrls = aiPageUrls(library);
		if (pageUrls.length === 0) {
			await setLibraryNote(deps, library, "no docs site, only GitHub");
			stats.none++;
			return;
		}
		const { links, pages } = await readAiPages(library, pageUrls, network);
		if (links.size === 0) {
			await setLibraryNote(
				deps,
				library,
				pages.length === 0
					? "docs page unreadable"
					: "no links on the docs page"
			);
			stats.none++;
			return;
		}
		stats.calls++;
		const answer = (
			await deps.ai.queryObject(
				buildComponentsAiPrompt(library, pages, [...links.values()]),
				COMPONENTS_AI_SYSTEM,
				ComponentListSchema,
				AI_TIMEOUT_MS,
				{ model: deps.ai.triageModel }
			)
		).object;
		const components = componentsFromAnswer(answer, [...links.values()]);
		if (components.length === 0) {
			await setLibraryNote(deps, library, "no component pages found");
			stats.none++;
			return;
		}
		const enriched = await enrichComponents(
			{
				description: library.description,
				docsUrl: library.docsUrl,
				homepageUrl: library.homepageUrl,
			},
			components,
			network,
			"ai"
		);
		const synced = await syncLibraryComponents(
			Entry,
			library,
			{ components: enriched, notes: [], source: "ai" },
			{ now: deps.now(), ref: "bulk-components-ai" }
		);
		stats.withComponents++;
		stats.components += enriched.length;
		deps.log(
			`components-ai: ${library.slug} ${enriched.length} components (published ${synced.published}, drafts ${synced.drafts})`
		);
	};

	try {
		await runPool(
			libraries,
			options.concurrency ?? AI_DEFAULT_CONCURRENCY,
			async (library) => {
				try {
					await one(library);
				} catch (error) {
					if (deps.ai.limitRetryAt(error)) {
						throw error;
					}
					stats.errors++;
					deps.log(
						`components-ai: ${library.slug} failed: ${errorText(error)}`
					);
				}
			},
			(error) => deps.ai.limitRetryAt(error) !== null
		);
	} catch (error) {
		const retryAt = deps.ai.limitRetryAt(error);
		throw retryAt ? new StageLimitError("components-ai", retryAt) : error;
	}
	stats.seconds = (Date.now() - started) / 1000;
	return stats;
}

/** Stage `github-watch`: one watch run; changed libraries are discovered again. */
export async function runGithubWatchStage(
	deps: PipelineDeps,
	options: { limit?: number },
	network: DiscoveryNetwork = componentNetwork()
): Promise<GithubWatchStats> {
	await deps.connect();
	const { Entry } = deps.models;
	const state = {};
	return runGithubWatch(Entry, {
		limit: options.limit,
		log: deps.log,
		now: deps.now,
		onLibraryChanged: async (library) => {
			await syncOneLibrary(Entry, library, network, state, {
				now: deps.now(),
				ref: "github-watch",
			});
		},
	});
}
