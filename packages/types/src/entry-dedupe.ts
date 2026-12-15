/**
 * When two catalog entries are the same product. Pure, so every insert path
 * (bulk pipeline, legacy scraper, admin form, approvals, user requests) and
 * the cleanup script decide the same way.
 *
 * An entry has dedupe keys, stored on the entry and held unique by the
 * database:
 * - `url:<kind>:<canonical url>` for its repo, and for its homepage when it
 *   has no repo of its own (one company site often fronts many repos, like
 *   "firecrawl.dev" for Firecrawl and its Web Agent),
 * - `name:<kind>:<name>@<site>` for its name on its site, so
 *   "papra.app" and "papra.app/en" or "docs.zen-browser.app" and
 *   "zen-browser.app" for the same name are one product.
 *
 * Components have no keys: a library may list the same demo URL many times.
 */
import { canonicalizeUrl } from "./canonical-url.ts";

export interface DedupeEntryInput {
	homepageUrl?: string | null;
	kind?: string | null;
	name?: string | null;
	repoUrl?: string | null;
}

/** Hosts where a path, not the host, names the product. */
const PATH_HOSTS = new Set([
	"github.com",
	"gitlab.com",
	"bitbucket.org",
	"codeberg.org",
	"huggingface.co",
	"npmjs.com",
	"pypi.org",
	"crates.io",
	"marketplace.visualstudio.com",
	"chromewebstore.google.com",
	"chrome.google.com",
	"addons.mozilla.org",
	"apps.apple.com",
	"play.google.com",
	"producthunt.com",
	"medium.com",
	"substack.com",
	"notion.so",
	"notion.site",
	"docs.google.com",
	"sites.google.com",
	"smithery.ai",
	"glama.ai",
	"mcp.so",
]);

/** Posts and videos: the whole URL is the site. */
const POST_HOSTS = new Set([
	"x.com",
	"youtube.com",
	"linkedin.com",
	"reddit.com",
]);

/** Hosts that give every customer a subdomain: the subdomain is the site. */
const TENANT_SUFFIXES = [
	"github.io",
	"gitlab.io",
	"vercel.app",
	"netlify.app",
	"pages.dev",
	"workers.dev",
	"readthedocs.io",
	"herokuapp.com",
	"web.app",
	"firebaseapp.com",
	"fly.dev",
	"onrender.com",
	"up.railway.app",
	"railway.app",
	"streamlit.app",
	"hf.space",
	"gitbook.io",
	"framer.website",
	"framer.app",
	"webflow.io",
	"replit.app",
	"repl.co",
	"glitch.me",
	"deno.dev",
	"surge.sh",
	"carrd.co",
	"wixsite.com",
	"blogspot.com",
	"substack.com",
	"notion.site",
	"lovable.app",
	"bolt.new",
	"azurewebsites.net",
	"appspot.com",
	"mintlify.app",
	"super.site",
];

/** Two-label public suffixes, so "acme.co.uk" stays "acme.co.uk". */
const SECOND_LEVEL = new Set([
	"co",
	"com",
	"net",
	"org",
	"gov",
	"edu",
	"ac",
	"or",
	"ne",
	"go",
]);

const NAME_DROP_RE = /[^\p{L}\p{N}]+/gu;
const DIACRITICS_RE = /\p{M}+/gu;
const PATH_SEGMENTS = 2;

/** Lower case letters and digits only: "Zen Browser" and "zen-browser". */
export function entryNameKey(name: string | null | undefined): string {
	return (name ?? "")
		.normalize("NFKD")
		.replace(DIACRITICS_RE, "")
		.toLowerCase()
		.replace(NAME_DROP_RE, "");
}

function registrableHost(host: string): string {
	const tenant = TENANT_SUFFIXES.find(
		(suffix) => host === suffix || host.endsWith(`.${suffix}`)
	);
	const labels = host.split(".");
	if (tenant) {
		const keep = tenant.split(".").length + 1;
		return labels.slice(-keep).join(".");
	}
	const secondLast = labels.at(-2) ?? "";
	const tld = labels.at(-1) ?? "";
	const keep = tld.length === 2 && SECOND_LEVEL.has(secondLast) ? 3 : 2;
	return labels.slice(-keep).join(".");
}

/**
 * The site a product lives on: the registrable domain, the tenant on a
 * hosting platform, or the first path segments on a code host or store.
 * Null when the URL is not http(s).
 */
export function siteKey(url: string | null | undefined): string | null {
	const canonical = url ? canonicalizeUrl(url) : null;
	if (!canonical) {
		return null;
	}
	const parsed = new URL(canonical);
	const host = parsed.hostname;
	const base = registrableHost(host);
	if (POST_HOSTS.has(base)) {
		return canonical;
	}
	if (PATH_HOSTS.has(host) || PATH_HOSTS.has(base)) {
		const segments = parsed.pathname
			.toLowerCase()
			.split("/")
			.filter(Boolean)
			.slice(0, PATH_SEGMENTS);
		return segments.length > 0 ? `${host}/${segments.join("/")}` : canonical;
	}
	return base;
}

/**
 * Every dedupe key of an entry, sorted, or undefined when it has none (a
 * component, or no usable URL). Never an empty array, so the unique index
 * of the keys only ever sees real keys.
 */
export function entryDedupeKeys(entry: DedupeEntryInput): string[] | undefined {
	const kind = entry.kind ?? "";
	if (!kind || kind === "component") {
		return;
	}
	const keys = new Set<string>();
	const home = entry.homepageUrl ? canonicalizeUrl(entry.homepageUrl) : null;
	// A skill or a server in a folder of a shared repo is one of many there:
	// the repo is not its key, its folder is.
	const ownRepo = entryOwnRepo(entry);
	if (home && (!ownRepo || home === ownRepo)) {
		keys.add(`url:${kind}:${home}`);
	}
	if (ownRepo) {
		keys.add(`url:${kind}:${ownRepo}`);
	}
	const name = entryNameKey(entry.name);
	const site = siteKey(entry.homepageUrl);
	if (name.length >= 2 && site) {
		keys.add(`name:${kind}:${name}@${site}`);
	}
	return keys.size > 0 ? [...keys].sort(byCodeUnit) : undefined;
}

/**
 * The repo that names an entry, canonical, or null: none for an entry in a
 * folder of a shared repo. Two entries with different repos are never one
 * product, whatever else they share.
 */
export function entryOwnRepo(entry: DedupeEntryInput): string | null {
	const home = entry.homepageUrl ? canonicalizeUrl(entry.homepageUrl) : null;
	const repo = entry.repoUrl ? canonicalizeUrl(entry.repoUrl) : null;
	return repo && !home?.startsWith(`${repo}/`) ? repo : null;
}

function byCodeUnit(a: string, b: string): number {
	if (a < b) {
		return -1;
	}
	return a > b ? 1 : 0;
}

/** Raw spellings of a URL an entry stored before keys existed may use. */
export function urlSpellings(url: string | null | undefined): string[] {
	const canonical = url ? canonicalizeUrl(url) : null;
	if (!(url && canonical)) {
		return [];
	}
	const bare = canonical.replace("https://", "");
	const out = new Set<string>([url.trim(), canonical, `${canonical}/`]);
	for (const prefix of ["http://", "https://www.", "http://www."]) {
		out.add(`${prefix}${bare}`);
		out.add(`${prefix}${bare}/`);
	}
	return [...out];
}

/** Groups of items that share a key, by union of every key they share. */
export function groupByKeys<T>(
	items: readonly T[],
	keysOf: (item: T) => readonly string[] | undefined
): T[][] {
	const parent = items.map((_, i) => i);
	const root = (i: number): number => {
		let at = i;
		while (parent[at] !== at) {
			const up = parent[at] ?? at;
			parent[at] = parent[up] ?? up;
			at = up;
		}
		return at;
	};
	const firstWithKey = new Map<string, number>();
	for (const [i, item] of items.entries()) {
		for (const key of keysOf(item) ?? []) {
			const first = firstWithKey.get(key);
			if (first === undefined) {
				firstWithKey.set(key, i);
			} else {
				parent[root(i)] = root(first);
			}
		}
	}
	const groups = new Map<number, T[]>();
	for (const [i, item] of items.entries()) {
		const r = root(i);
		const group = groups.get(r) ?? [];
		group.push(item);
		groups.set(r, group);
	}
	return [...groups.values()].filter((group) => group.length > 1);
}
