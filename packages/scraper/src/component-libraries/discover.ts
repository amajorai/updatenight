/**
 * Component discovery for one library, without AI. Sources in order, the
 * first that yields components wins: shadcn registry JSON, sitemap, HTML
 * component index, GitHub file tree. Every request goes through the
 * guarded fetch of `../component-libraries.ts`.
 */

import { deadPictureChecker } from "../bulk/picture-check.ts";
import {
	assertPublicHttpsUrl,
	fetchPublicHtml,
	fetchPublicText,
	MAX_COMPONENTS_PER_LIBRARY,
	PublicFetchError,
	parseComponentLibraryIndex,
} from "../component-libraries.ts";
import { errorText } from "../error-text.ts";
import type {
	DiscoveredComponent,
	DiscoveryNetwork,
	DiscoveryResult,
	DiscoveryRunState,
	LibraryInput,
} from "./discover-types.ts";
import {
	githubTreeUrl,
	parseGithubRepoUrl,
	parseGithubTree,
} from "./github-tree.ts";
import { isSkippedComponentSlug } from "./names.ts";
import {
	parseShadcnRegistry,
	registryCandidateUrls,
	registryInstallSnippet,
	registryItemUrl,
} from "./registry.ts";
import { stripDashes } from "./rules.ts";
import {
	componentPagesFromUrls,
	isSameSite,
	parseSitemap,
	siteHost,
} from "./sitemap.ts";

export { enrichComponents } from "./discover-enrich.ts";
export type {
	DiscoveredComponent,
	DiscoveryNetwork,
	DiscoveryResult,
	DiscoveryRunState,
	DiscoverySource,
	EnrichedComponent,
	LibraryInput,
} from "./discover-types.ts";

export const JSON_CONTENT_TYPES = ["application/json", "text/plain"] as const;
export const XML_CONTENT_TYPES = [
	"application/xml",
	"text/xml",
	"text/plain",
] as const;
const KNOWN_REDIRECT_HOSTS = new Set(["raw.githubusercontent.com"]);
const COMPONENT_INDEX_PATH_RE = /(component|^ui$|blocks|elements|widgets)/i;

export function defaultDiscoveryNetwork(
	githubToken?: string
): DiscoveryNetwork {
	return {
		assertPublicHttpsUrl,
		fetchHtml: fetchPublicHtml,
		fetchText: fetchPublicText,
		githubToken,
		// Remembered for the run: many components share one picture.
		isDeadPicture: deadPictureChecker(),
	};
}

/**
 * Redirects of registry and sitemap requests: same site (with or without
 * `www.`), a subdomain either way, or a known host. The redirect cap and
 * the public address checks of the guarded fetch still apply.
 */
export function allowSiteRedirect(from: URL, to: URL): boolean {
	if (KNOWN_REDIRECT_HOSTS.has(to.hostname)) {
		return true;
	}
	const a = siteHost(from.hostname);
	const b = siteHost(to.hostname);
	return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

function errorNote(error: unknown): string {
	if (error instanceof PublicFetchError && error.code === "http") {
		return `HTTP ${error.status}`;
	}
	return errorText(error, 120);
}

function siteOrigins(library: LibraryInput): string[] {
	const origins: string[] = [];
	for (const value of [library.docsUrl, library.homepageUrl]) {
		if (!value) {
			continue;
		}
		try {
			const url = new URL(value);
			if (url.protocol === "https:" && url.hostname !== "github.com") {
				origins.push(url.origin);
			}
		} catch {
			// not a URL
		}
	}
	return [...new Set(origins)];
}

class SitemapCache {
	private readonly cache = new Map<string, Promise<string[]>>();
	private readonly network: DiscoveryNetwork;

	constructor(network: DiscoveryNetwork) {
		this.network = network;
	}

	/** Every page URL of the sitemaps of `origin`, one index level deep. */
	urls(origin: string): Promise<string[]> {
		let pending = this.cache.get(origin);
		if (!pending) {
			pending = this.load(origin);
			this.cache.set(origin, pending);
		}
		return pending;
	}

	private async load(origin: string): Promise<string[]> {
		const options = { allowRedirect: allowSiteRedirect };
		const root = await this.network.fetchText(
			`${origin}/sitemap.xml`,
			XML_CONTENT_TYPES,
			options
		);
		const parsed = parseSitemap(root.text, root.url);
		const urls = [...parsed.urls];
		for (const child of parsed.children) {
			try {
				const page = await this.network.fetchText(
					child,
					XML_CONTENT_TYPES,
					options
				);
				urls.push(...parseSitemap(page.text, page.url).urls);
			} catch {
				// one broken child sitemap does not stop the others
			}
		}
		return urls;
	}
}

async function tryRegistry(
	library: LibraryInput,
	network: DiscoveryNetwork,
	notes: string[]
): Promise<{ components: DiscoveredComponent[]; url: string } | undefined> {
	const github = parseGithubRepoUrl(library.repoUrl);
	const candidates = registryCandidateUrls({
		docsUrl: library.docsUrl,
		github,
		homepageUrl: library.homepageUrl,
	});
	let lastError = "no candidate URL";
	for (const candidate of candidates) {
		try {
			const page = await network.fetchText(candidate, JSON_CONTENT_TYPES, {
				allowRedirect: allowSiteRedirect,
			});
			const registry = parseShadcnRegistry(
				page.text,
				MAX_COMPONENTS_PER_LIBRARY
			);
			if (!registry) {
				lastError = "not a registry document";
				continue;
			}
			if (registry.components.length === 0) {
				lastError = "registry has no ui, component or block items";
				continue;
			}
			const components: DiscoveredComponent[] = registry.components.map(
				(item) => ({
					block: item.block,
					description: item.description
						? stripDashes(item.description)
						: undefined,
					name: stripDashes(item.name),
					slug: item.slug,
				})
			);
			await addInstallSnippets(
				page.url,
				registry.components,
				components,
				network
			);
			return { components, url: page.url };
		} catch (error) {
			lastError = errorNote(error);
		}
	}
	notes.push(`registry: ${lastError} (${candidates.length} URLs tried)`);
	return;
}

/** Install snippets when the item URL of the first item answers. */
async function addInstallSnippets(
	registryUrl: string,
	items: ReadonlyArray<{ itemName: string }>,
	components: DiscoveredComponent[],
	network: DiscoveryNetwork
): Promise<void> {
	const first = items[0];
	const firstUrl = first
		? registryItemUrl(registryUrl, first.itemName)
		: undefined;
	if (!(first && firstUrl)) {
		return;
	}
	try {
		await network.fetchText(firstUrl, JSON_CONTENT_TYPES, {
			allowRedirect: allowSiteRedirect,
		});
	} catch {
		return;
	}
	items.forEach((item, index) => {
		const itemUrl = registryItemUrl(registryUrl, item.itemName);
		const component = components[index];
		if (itemUrl && component) {
			component.installSnippet = registryInstallSnippet(itemUrl, item.itemName);
		}
	});
}

/** Docs page URLs for registry components, from the sitemap or a probed pattern. */
async function addRegistryDocsPages(
	library: LibraryInput,
	components: DiscoveredComponent[],
	sitemaps: SitemapCache,
	network: DiscoveryNetwork
): Promise<void> {
	const origins = siteOrigins(library);
	const pages = await sitemapComponentPages(origins, sitemaps);
	if (pages.size > 0) {
		for (const component of components) {
			component.docsUrl = pages.get(component.slug);
		}
		return;
	}
	await probeDocsPagePattern(origins, components, network);
}

/** Component page URL by slug from the sitemaps of every origin. */
async function sitemapComponentPages(
	origins: readonly string[],
	sitemaps: SitemapCache
): Promise<Map<string, string>> {
	const pages = new Map<string, string>();
	for (const origin of origins) {
		try {
			for (const link of componentPagesFromUrls(
				await sitemaps.urls(origin),
				MAX_COMPONENTS_PER_LIBRARY * 2
			)) {
				if (!pages.has(link.slug)) {
					pages.set(link.slug, link.url);
				}
			}
		} catch {
			// no sitemap on this origin
		}
	}
	return pages;
}

/** Probes the docs page of the first component under the usual prefixes. */
async function probeDocsPagePattern(
	origins: readonly string[],
	components: DiscoveredComponent[],
	network: DiscoveryNetwork
): Promise<void> {
	const first = components[0];
	if (!first) {
		return;
	}
	for (const origin of origins) {
		for (const prefix of ["/docs/components/", "/components/"]) {
			try {
				await network.fetchHtml(`${origin}${prefix}${first.slug}`);
			} catch {
				continue;
			}
			for (const component of components) {
				component.docsUrl = `${origin}${prefix}${component.slug}`;
			}
			return;
		}
	}
}

async function trySitemap(
	library: LibraryInput,
	sitemaps: SitemapCache,
	notes: string[]
): Promise<DiscoveredComponent[] | undefined> {
	const origins = siteOrigins(library);
	if (origins.length === 0) {
		notes.push("sitemap: no site other than GitHub");
		return;
	}
	let lastError = "no component pages in the sitemap";
	for (const origin of origins) {
		try {
			const links = componentPagesFromUrls(
				await sitemaps.urls(origin),
				MAX_COMPONENTS_PER_LIBRARY
			);
			if (links.length > 0) {
				return links.map((link) => ({
					block: false,
					docsUrl: link.url,
					name: link.name,
					slug: link.slug,
				}));
			}
		} catch (error) {
			lastError = errorNote(error);
		}
	}
	notes.push(`sitemap: ${lastError}`);
	return;
}

function looksLikeComponentIndex(value: string): boolean {
	try {
		const segments = new URL(value).pathname.split("/").filter(Boolean);
		const last = segments.at(-1);
		return Boolean(last && COMPONENT_INDEX_PATH_RE.test(last));
	} catch {
		return false;
	}
}

async function tryHtmlIndex(
	library: LibraryInput,
	network: DiscoveryNetwork,
	notes: string[]
): Promise<DiscoveredComponent[] | undefined> {
	const candidates: string[] = [];
	if (library.docsUrl && looksLikeComponentIndex(library.docsUrl)) {
		candidates.push(library.docsUrl);
	}
	for (const origin of siteOrigins(library)) {
		candidates.push(`${origin}/docs/components`, `${origin}/components`);
	}
	let lastError = "no component links";
	for (const candidate of [...new Set(candidates)]) {
		try {
			const page = await network.fetchHtml(candidate);
			const index = parseComponentLibraryIndex(page.url, page.html);
			const links = index.components.filter(
				(link) => !isSkippedComponentSlug(link.slug)
			);
			if (links.length > 0) {
				return links.map((link) => ({
					block: false,
					docsUrl: link.url,
					name: stripDashes(link.name).slice(0, 120),
					slug: link.slug,
				}));
			}
		} catch (error) {
			lastError = errorNote(error);
		}
	}
	notes.push(
		`html: ${candidates.length === 0 ? "no site other than GitHub" : lastError}`
	);
	return;
}

async function tryGithubTree(
	library: LibraryInput,
	network: DiscoveryNetwork,
	state: DiscoveryRunState,
	notes: string[]
): Promise<DiscoveredComponent[] | undefined> {
	const ref = parseGithubRepoUrl(library.repoUrl);
	if (!ref) {
		notes.push("tree: no GitHub repository");
		return;
	}
	if (state.treeStopped) {
		notes.push(`tree: skipped, ${state.treeStopped}`);
		return;
	}
	try {
		const page = await network.fetchText(
			githubTreeUrl(ref),
			["application/json"],
			{
				accept: "application/vnd.github+json",
				allowRedirect: (_from, to) => to.hostname === "api.github.com",
				...(network.githubToken
					? {
							hostHeaders: {
								headers: { Authorization: `Bearer ${network.githubToken}` },
								host: "api.github.com",
							},
						}
					: {}),
			}
		);
		const tree = parseGithubTree(page.text, MAX_COMPONENTS_PER_LIBRARY);
		if (tree && tree.components.length > 0) {
			return tree.components.map((item) => ({
				block: false,
				name: item.name,
				slug: item.slug,
			}));
		}
		notes.push(
			`tree: no component files${tree?.truncated ? " (tree truncated)" : ""}`
		);
	} catch (error) {
		if (
			error instanceof PublicFetchError &&
			error.code === "http" &&
			(error.status === 403 || error.status === 429)
		) {
			state.treeStopped = `GitHub API rate limit (HTTP ${error.status})`;
		}
		notes.push(`tree: ${errorNote(error)}`);
	}
	return;
}

/** Runs the four sources in order and stops at the first with components. */
export async function discoverLibraryComponents(
	library: LibraryInput,
	network: DiscoveryNetwork,
	state: DiscoveryRunState = {}
): Promise<DiscoveryResult> {
	const notes: string[] = [];
	const sitemaps = new SitemapCache(network);

	const registry = await tryRegistry(library, network, notes);
	if (registry) {
		await addRegistryDocsPages(library, registry.components, sitemaps, network);
		return {
			components: registry.components,
			notes,
			source: "registry",
			sourceUrl: registry.url,
		};
	}
	const fromSitemap = await trySitemap(library, sitemaps, notes);
	if (fromSitemap) {
		return { components: fromSitemap, notes, source: "sitemap" };
	}
	const fromHtml = await tryHtmlIndex(library, network, notes);
	if (fromHtml) {
		return { components: fromHtml, notes, source: "html" };
	}
	const fromTree = await tryGithubTree(library, network, state, notes);
	if (fromTree) {
		return { components: fromTree, notes, source: "tree" };
	}
	return { components: [], notes, source: "none" };
}

export function isOnLibrarySite(library: LibraryInput, value: string): boolean {
	try {
		const url = new URL(value);
		return siteOrigins(library).some((origin) =>
			isSameSite(new URL(origin), url)
		);
	} catch {
		return false;
	}
}
