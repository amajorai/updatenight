import type { DiscoveryNetwork } from "./discover-types.ts";
import { isUnread } from "./fetch-failure.ts";
import { parseSitemap, siteHost } from "./sitemap.ts";

export const XML_CONTENT_TYPES = [
	"application/xml",
	"text/xml",
	"text/plain",
] as const;
const KNOWN_REDIRECT_HOSTS = new Set(["raw.githubusercontent.com"]);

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

/** The sitemaps read in one discovery, each origin once. */
export class SitemapCache {
	/** Origins with a sitemap file that did not answer. */
	readonly partial = new Set<string>();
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
			} catch (error) {
				// one broken child sitemap does not stop the others
				if (isUnread(error)) {
					this.partial.add(origin);
				}
			}
		}
		return urls;
	}
}
