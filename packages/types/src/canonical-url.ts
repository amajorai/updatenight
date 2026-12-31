/**
 * URL canonicalization and skip rules. Pure functions shared by every path
 * that stores a link: the bulk pipeline, the legacy scraper, the admin forms
 * and the duplicate checks of entries and news, so they all agree on when
 * two links name the same page.
 */

const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
const TRAILING_PUNCTUATION = new Set(".,;:!?'\"*_~>");
const WWW_RE = /^www\./;
const TRAILING_DOT_RE = /\.$/;
const TRAILING_SLASHES_RE = /\/+$/;
const GIT_SUFFIX_RE = /\.git$/;
const MEDIA_EXTENSION_RE = /\.(png|jpe?g|gif|mp4|webp|mov|webm|avif|heic)$/i;
const GITHUB_REPO_PATH_RE = /^\/([^/]+)\/([^/]+)(\/.*)?$/;
const GITHUB_TREE_ROOT_RE = /^\/tree\/[^/]+$/;
const GITHUB_README_RE = /^\/blob\/[^/]+\/readme(\.[a-z]+)?$/i;
const HTTP_LINK_RE = /^https?:\/\//i;
/** Between two links in one field: a space, or a comma that ends a link. */
const LINK_BREAK_RE = /\s+|[,;](?=\s|$|https?:\/\/)/i;
/** A longer "link" is a model that went on writing. */
const MAX_ANSWER_LINK_LENGTH = 1000;
/** GitHub's own limit for the name of a repository. */
const MAX_REPO_NAME_LENGTH = 100;
const YOUTUBE_ID_RE = /^\/([\w-]{6,})$/;

const TWITTER_HOSTS = new Set([
	"twitter.com",
	"mobile.twitter.com",
	"fixupx.com",
	"fxtwitter.com",
	"vxtwitter.com",
	"fixvx.com",
	"x.com",
	"mobile.x.com",
]);

const YOUTUBE_HOSTS = new Set([
	"youtube.com",
	"m.youtube.com",
	"music.youtube.com",
]);

const TRACKING_PARAMS = new Set([
	"fbclid",
	"gclid",
	"dclid",
	"msclkid",
	"igshid",
	"mc_cid",
	"mc_eid",
	"si",
	"ref",
	"ref_src",
	"ref_url",
]);

/** Query params that only carry share tracking on x.com. */
const X_TRACKING_PARAMS = new Set(["s", "t"]);

/** First path parts on github.com that are no owner of a repository. */
const GITHUB_SITE_PATHS = new Set([
	"apps",
	"collections",
	"features",
	"marketplace",
	"orgs",
	"sponsors",
	"topics",
]);

/** Hosts whose links are never catalog or news material. */
const SKIPPED_HOSTS = [
	"discord.com",
	"discord.gg",
	"discordapp.com",
	"discordapp.net",
	"discord.new",
	"t.me",
	"telegram.me",
	"telegram.dog",
	"tenor.com",
	"giphy.com",
	"gph.is",
	"updatenight.com",
];

export type SkipReason =
	| "chat platform link"
	| "media file"
	| "gif"
	| "own site"
	| "invalid url";

function hostMatches(host: string, domain: string): boolean {
	return host === domain || host.endsWith(`.${domain}`);
}

/**
 * The query of a link without its tracking parts, sorted by name: "?a=1&b=2",
 * or "" when nothing is left. `host` is in lower case without www.
 */
export function cleanQuery(url: URL, host: string): string {
	const kept: [string, string][] = [];
	for (const [key, value] of url.searchParams) {
		const lower = key.toLowerCase();
		if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
			continue;
		}
		if (host === "x.com" && X_TRACKING_PARAMS.has(lower)) {
			continue;
		}
		kept.push([key, value]);
	}
	if (kept.length === 0) {
		return "";
	}
	kept.sort(([a], [b]) => (a < b ? -1 : Number(a > b)));
	return `?${new URLSearchParams(kept).toString()}`;
}

function canonicalGithubPath(path: string): string {
	const match = GITHUB_REPO_PATH_RE.exec(path);
	if (!match) {
		return path;
	}
	const owner = match[1] ?? "";
	const repo = (match[2] ?? "").replace(GIT_SUFFIX_RE, "");
	const rest = (match[3] ?? "").replace(TRAILING_SLASHES_RE, "");
	if (
		rest === "" ||
		GITHUB_TREE_ROOT_RE.test(rest) ||
		GITHUB_README_RE.test(rest)
	) {
		return `/${owner}/${repo}`.toLowerCase();
	}
	return `/${owner.toLowerCase()}/${repo.toLowerCase()}${rest}`;
}

/**
 * Returns the canonical form of a URL, or null when it is not an http(s) URL.
 * Lower-case host without www, https, no fragment, no tracking params, sorted
 * query, no trailing slash, Twitter mirrors on x.com, youtu.be on youtube.com,
 * and GitHub repo root links on the bare repo URL.
 */
export function canonicalizeUrl(input: string): string | null {
	let url: URL;
	try {
		url = new URL(input.trim());
	} catch {
		return null;
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") {
		return null;
	}
	if (url.username || url.password) {
		return null;
	}
	let host = url.hostname
		.toLowerCase()
		.replace(TRAILING_DOT_RE, "")
		.replace(WWW_RE, "");
	if (!host) {
		return null;
	}
	let path = url.pathname;
	let search = "";

	if (TWITTER_HOSTS.has(host)) {
		host = "x.com";
	}

	if (host === "youtu.be") {
		const id = YOUTUBE_ID_RE.exec(path)?.[1];
		if (id) {
			host = "youtube.com";
			const params = new URLSearchParams(url.search);
			params.set("v", id);
			url = new URL(`https://youtube.com/watch?${params.toString()}`);
			path = "/watch";
		}
	} else if (YOUTUBE_HOSTS.has(host)) {
		host = "youtube.com";
	}

	if (host === "github.com") {
		path = canonicalGithubPath(path);
	}

	path = path.replace(TRAILING_SLASHES_RE, "");
	search = cleanQuery(url, host);
	const port =
		url.port && url.port !== "443" && url.port !== "80" ? `:${url.port}` : "";
	return `https://${host}${port}${path}${search}`;
}

/**
 * The link in a link field that a model filled in, or undefined. Models put
 * notes behind a link ("https://github.com/a/b (inferred from the name)"),
 * and `new URL` takes such a text as one long address. A link with a note is
 * a guess and is not used; of several links the first one counts.
 */
export function linkFromAnswer(value: unknown): string | undefined {
	if (typeof value !== "string") {
		return;
	}
	const [first, ...rest] = value.split(LINK_BREAK_RE).filter(Boolean);
	if (
		!(first && HTTP_LINK_RE.test(first) && URL.canParse(first)) ||
		first.length > MAX_ANSWER_LINK_LENGTH ||
		rest.some((part) => !HTTP_LINK_RE.test(part))
	) {
		return;
	}
	return first;
}

/**
 * The same for the source repository. A GitHub link must name a repository,
 * not only its owner; a page of it, such as its releases, gives the
 * repository. A folder or file in it stays as it is.
 */
export function repoLinkFromAnswer(value: unknown): string | undefined {
	const link = linkFromAnswer(value);
	if (!link) {
		return;
	}
	const url = new URL(link);
	if (url.hostname.replace(WWW_RE, "") !== "github.com") {
		return link;
	}
	const [owner, repo, page] = url.pathname.split("/").filter(Boolean);
	if (
		!(owner && repo) ||
		repo.length > MAX_REPO_NAME_LENGTH ||
		GITHUB_SITE_PATHS.has(owner.toLowerCase())
	) {
		return;
	}
	return !page || page === "tree" || page === "blob"
		? link
		: `https://github.com/${owner}/${repo}`;
}

/** Why a canonical URL is not worth storing, or null when it should be kept. */
export function skipReasonForUrl(canonical: string): SkipReason | null {
	let url: URL;
	try {
		url = new URL(canonical);
	} catch {
		return "invalid url";
	}
	const host = url.hostname;
	if (
		hostMatches(host, "tenor.com") ||
		hostMatches(host, "giphy.com") ||
		host === "gph.is"
	) {
		return "gif";
	}
	if (hostMatches(host, "updatenight.com")) {
		return "own site";
	}
	if (SKIPPED_HOSTS.some((domain) => hostMatches(host, domain))) {
		return "chat platform link";
	}
	if (MEDIA_EXTENSION_RE.test(url.pathname)) {
		return "media file";
	}
	return null;
}

function trimTrailingPunctuation(value: string): string {
	let end = value.length;
	while (end > 0 && TRAILING_PUNCTUATION.has(value.charAt(end - 1))) {
		end--;
	}
	return value.slice(0, end);
}

function trimUrlToken(raw: string): string {
	let value = trimTrailingPunctuation(raw);
	// A closing paren with no opening one belongs to the text around it,
	// as in "(see https://example.com)" or a Markdown link.
	while (value.endsWith(")")) {
		const opens = value.split("(").length - 1;
		const closes = value.split(")").length - 1;
		if (closes <= opens) {
			break;
		}
		value = trimTrailingPunctuation(value.slice(0, -1));
	}
	return value;
}

/** Every http(s) URL in a message text, trimmed of surrounding punctuation. */
export function extractUrlsFromText(text: string): string[] {
	const found = text.match(URL_IN_TEXT_RE) ?? [];
	return [...new Set(found.map(trimUrlToken).filter(Boolean))];
}

/**
 * Canonical URLs worth storing from a list of raw URLs, deduplicated, in
 * their first-seen order.
 */
export function keepableUrls(urls: readonly string[]): string[] {
	const kept: string[] = [];
	const seen = new Set<string>();
	for (const raw of urls) {
		const canonical = canonicalizeUrl(raw);
		if (!canonical || seen.has(canonical) || skipReasonForUrl(canonical)) {
			continue;
		}
		seen.add(canonical);
		kept.push(canonical);
	}
	return kept;
}
