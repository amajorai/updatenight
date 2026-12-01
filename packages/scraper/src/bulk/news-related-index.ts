import {
	isDistinctiveName,
	lowerCaseWordCounts,
	type NameMatcher,
	nameFound,
	nameKey,
	nameMatcher,
	nameQuoted,
} from "./news-related-names.ts";

export const MAX_RELATED = 5;
const LEADING_WWW_RE = /^www\./;
const TRAILING_SLASHES_RE = /\/+$/;
const RANDOM_SLUG_SUFFIX_RE = /-[a-z0-9]{6}$/;
const GITHUB_REPO_IN_TEXT_RE =
	/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)/gi;
const GIT_SUFFIX_RE = /\.git$/i;
const NON_SLUG_RE = /[^a-z0-9]+/g;
const HYPHEN_RE = /-/g;

/** Hosts many different projects live on: a host alone says nothing. */
const PLATFORM_HOSTS = new Set([
	"x.com",
	"twitter.com",
	"youtube.com",
	"youtu.be",
	"github.com",
	"gist.github.com",
	"gitlab.com",
	"medium.com",
	"substack.com",
	"reddit.com",
	"news.ycombinator.com",
	"linkedin.com",
	"npmjs.com",
	"pypi.org",
	"crates.io",
	"docs.rs",
	"huggingface.co",
	"arxiv.org",
	"producthunt.com",
	"apps.apple.com",
	"play.google.com",
	"chromewebstore.google.com",
	"chrome.google.com",
	"marketplace.visualstudio.com",
	"docs.google.com",
	"discord.com",
	"discord.gg",
	"t.me",
	"vercel.app",
	"notion.site",
]);

export interface RelatedEntry {
	_id: unknown;
	homepageUrl?: string;
	kind?: string;
	name: string;
	repoUrl?: string;
	slug: string;
}

export interface RelatedStory {
	sourceUrl: string;
	summary?: string;
	title: string;
}

interface IndexedEntry {
	homeHost?: string;
	homePath?: string;
	id: string;
	key: string;
	nameLength: number;
	names: NameMatcher[];
	repo?: string;
	slug?: string;
}

export interface RelatedIndex {
	byHost: Map<string, IndexedEntry[]>;
	byRepo: Map<string, IndexedEntry[]>;
	entries: IndexedEntry[];
}

function site(host: string): string {
	return host.toLowerCase().replace(LEADING_WWW_RE, "");
}

function parseUrl(value: string | undefined): URL | undefined {
	if (!value) {
		return;
	}
	try {
		return new URL(value);
	} catch {
		return;
	}
}

/** `owner/repo` of a GitHub repository URL, lower case. */
export function githubRepoKey(value: string | undefined): string | undefined {
	const url = parseUrl(value);
	if (!url || site(url.hostname) !== "github.com") {
		return;
	}
	const [owner, repo] = url.pathname.split("/").filter(Boolean);
	if (!(owner && repo)) {
		return;
	}
	return `${owner}/${repo.replace(GIT_SUFFIX_RE, "")}`.toLowerCase();
}

function slugKey(
	entry: RelatedEntry,
	wordCounts: ReadonlyMap<string, number>
): string | undefined {
	const slug = entry.slug.toLowerCase();
	const nameSlug = entry.name.toLowerCase().replace(NON_SLUG_RE, "-");
	// Drop the short random suffix a duplicate name gets.
	const base =
		RANDOM_SLUG_SUFFIX_RE.test(slug) && !nameSlug.endsWith(slug.slice(-7))
			? slug.replace(RANDOM_SLUG_SUFFIX_RE, "")
			: slug;
	return isDistinctiveName(base.replace(HYPHEN_RE, " "), wordCounts)
		? base
		: undefined;
}

/**
 * Where an entry lives, to tell two entries of one name apart: the site of
 * its homepage, and on GitHub the owner too.
 */
function homeOf(entry: RelatedEntry): string {
	const url = parseUrl(entry.homepageUrl ?? entry.repoUrl);
	if (!url) {
		return "";
	}
	const host = site(url.hostname);
	if (host !== "github.com") {
		return host;
	}
	const owner = url.pathname.split("/").find(Boolean) ?? "";
	return `${host}/${owner.toLowerCase()}`;
}

/**
 * Entries whose name a story may be matched on. Of several entries with one
 * name, the oldest is used when they all live on the same site (one product
 * added twice); when they live on different sites ("Zero", "Ghost") the
 * name alone cannot tell which, so none is.
 */
function nameOwners(entries: RelatedEntry[]): Set<string> {
	const groups = new Map<string, RelatedEntry[]>();
	for (const entry of entries) {
		const key = nameKey(entry.name);
		const group = groups.get(key);
		if (group) {
			group.push(entry);
		} else {
			groups.set(key, [entry]);
		}
	}
	const owners = new Set<string>();
	for (const group of groups.values()) {
		const homes = new Set(group.map(homeOf));
		if (homes.size > 1) {
			continue;
		}
		const oldest = group
			.map((entry) => String(entry._id))
			.sort((a, b) => a.localeCompare(b))[0];
		if (oldest) {
			owners.add(oldest);
		}
	}
	return owners;
}

function indexEntry(
	entry: RelatedEntry,
	wordCounts: ReadonlyMap<string, number>,
	owners: ReadonlySet<string>
): IndexedEntry {
	const id = String(entry._id);
	const repo = githubRepoKey(entry.repoUrl) ?? githubRepoKey(entry.homepageUrl);
	const home = parseUrl(entry.homepageUrl);
	const host = home ? site(home.hostname) : undefined;
	const homePath = home?.pathname.replace(TRAILING_SLASHES_RE, "") ?? "";
	const slug = slugKey(entry, wordCounts);
	const byName = owners.has(id) && isDistinctiveName(entry.name, wordCounts);
	return {
		id,
		key: nameKey(entry.name),
		names: byName ? [nameMatcher(entry.name)] : [],
		nameLength: entry.name.length,
		...(repo ? { repo } : {}),
		...(host && host !== "github.com" ? { homeHost: host, homePath } : {}),
		...(slug ? { slug } : {}),
	};
}

function addTo(
	map: Map<string, IndexedEntry[]>,
	key: string,
	item: IndexedEntry
) {
	const list = map.get(key);
	if (list) {
		list.push(item);
	} else {
		map.set(key, [item]);
	}
}

function pathSegments(item: IndexedEntry): number {
	return (item.homePath ?? "").split("/").filter(Boolean).length;
}

/**
 * `storyTexts` are the titles and summaries of all stories, to find names
 * that are plain words there (see `COMMON_IN_STORIES`).
 */
export function buildRelatedIndex(
	entries: RelatedEntry[],
	storyTexts: Iterable<string> = []
): RelatedIndex {
	const wordCounts = lowerCaseWordCounts(storyTexts);
	const owners = nameOwners(entries);
	const indexed = entries.map((entry) => indexEntry(entry, wordCounts, owners));
	const byRepo = new Map<string, IndexedEntry[]>();
	const byHost = new Map<string, IndexedEntry[]>();
	for (const item of indexed) {
		if (item.repo) {
			addTo(byRepo, item.repo, item);
		}
		if (item.homeHost) {
			addTo(byHost, item.homeHost, item);
		}
	}
	// A host shared by several entries matches only through the path of the
	// entry's homepage; a platform host needs at least two path segments,
	// like huggingface.co/org/model.
	for (const [host, list] of byHost) {
		const minSegments = PLATFORM_HOSTS.has(host) ? 2 : Number(list.length > 1);
		byHost.set(
			host,
			list.filter((item) => pathSegments(item) >= minSegments)
		);
	}
	return { byHost, byRepo, entries: indexed };
}

function repoKeysOf(story: RelatedStory): Set<string> {
	const keys = new Set<string>();
	const own = githubRepoKey(story.sourceUrl);
	if (own) {
		keys.add(own);
	}
	const text = `${story.title}\n${story.summary ?? ""}`;
	for (const match of text.matchAll(GITHUB_REPO_IN_TEXT_RE)) {
		keys.add(
			`${match[1]}/${(match[2] ?? "").replace(GIT_SUFFIX_RE, "")}`.toLowerCase()
		);
	}
	return keys;
}

function urlMatches(index: RelatedIndex, story: RelatedStory): Set<string> {
	const ids = new Set<string>();
	for (const key of repoKeysOf(story)) {
		for (const item of index.byRepo.get(key) ?? []) {
			ids.add(item.id);
		}
	}
	const url = parseUrl(story.sourceUrl);
	if (!url) {
		return ids;
	}
	const host = site(url.hostname);
	const path = url.pathname.replace(TRAILING_SLASHES_RE, "");
	for (const item of index.byHost.get(host) ?? []) {
		const prefix = item.homePath ?? "";
		if (prefix === "" || path === prefix || path.startsWith(`${prefix}/`)) {
			ids.add(item.id);
		}
	}
	if (PLATFORM_HOSTS.has(host)) {
		return ids;
	}
	// The entry's slug as a whole segment of a page about it, like /voxtype.
	const segments = new Set(path.toLowerCase().split("/").filter(Boolean));
	for (const item of index.entries) {
		if (item.slug && item.homeHost === host && segments.has(item.slug)) {
			ids.add(item.id);
		}
	}
	return ids;
}

export type RelatedVia = "url" | "title" | "summary";

export interface RelatedMatch {
	id: string;
	via: RelatedVia;
}

/** Where a story names an entry: in its title, its summary, or not at all. */
function nameVia(
	matcher: NameMatcher,
	title: string,
	summary: string
): RelatedVia | undefined {
	// A name the title puts in quotes is the story's code name, so the
	// summary's plain mentions of it are that too.
	if (nameQuoted(matcher, title)) {
		return;
	}
	if (nameFound(matcher, title)) {
		return "title";
	}
	if (!matcher.titleOnly && nameFound(matcher, summary)) {
		return "summary";
	}
	return;
}

/** Up to 5 entries a story is about, the most certain first, and why. */
export function relatedMatchesOf(
	index: RelatedIndex,
	story: RelatedStory
): RelatedMatch[] {
	const found = new Map<
		string,
		{ item: IndexedEntry; score: number; via: RelatedVia }
	>();
	const byId = new Map(index.entries.map((item) => [item.id, item]));
	const add = (item: IndexedEntry, score: number, via: RelatedVia) => {
		const known = found.get(item.id);
		if (!known || known.score < score) {
			found.set(item.id, { item, score, via });
		}
	};
	for (const id of urlMatches(index, story)) {
		const item = byId.get(id);
		if (item) {
			add(item, 1000, "url");
		}
	}
	const title = story.title ?? "";
	const summary = story.summary ?? "";
	for (const item of index.entries) {
		for (const matcher of item.names) {
			const via = nameVia(matcher, title, summary);
			if (via) {
				add(item, (via === "title" ? 200 : 100) + item.nameLength, via);
			}
		}
	}
	const ranked = [...found.values()].sort(
		(a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id)
	);
	// Two entries of one name (found through their URLs) show as one.
	const seen = new Set<string>();
	const matches: RelatedMatch[] = [];
	for (const { item, via } of ranked) {
		if (seen.has(item.key)) {
			continue;
		}
		seen.add(item.key);
		matches.push({ id: item.id, via });
		if (matches.length === MAX_RELATED) {
			break;
		}
	}
	return matches;
}

/** Up to 5 entry ids a story is about, the most certain first. */
export function relatedEntriesOf(
	index: RelatedIndex,
	story: RelatedStory
): string[] {
	return relatedMatchesOf(index, story).map((match) => match.id);
}
