/**
 * Links a news story to the catalog entries it is about, without a model:
 * the story's URL against an entry's repository and homepage, and entry
 * names against the story's title and summary. Names that are also plain
 * words count only through the URL, and at most 5 entries are linked.
 */
import type { PipelineDeps } from "./deps.ts";

export const MAX_RELATED = 5;
const MIN_NAME_LETTERS = 4;
/**
 * A one word name whose lower case form is written in this many stories is
 * a plain word there ("zero", "edit", "harness"), not a product.
 */
export const COMMON_IN_STORIES = 4;

const WORD_CHAR = "[\\p{L}\\p{N}]";
const LETTER_RE = /\p{L}/gu;
const UPPER_RE = /\p{Lu}/u;
const ONE_WORD_RE = /^\p{L}+$/u;
const LOWER_WORD_RE = /^\p{Ll}+$/u;
const LETTERS_AND_SPACES_RE = /^[\p{L} ]+$/u;
const UPPER_WORD_RE = /^\p{Lu}+$/u;
const WORDS_RE = /[\p{L}\p{N}]+/gu;
const SPACE_RE = /\s+/;
const ESCAPE_RE = /[.*+?^${}()|[\]\\]/g;
const LEADING_WWW_RE = /^www\./;
const TRAILING_SLASHES_RE = /\/+$/;
const RANDOM_SLUG_SUFFIX_RE = /-[a-z0-9]{6}$/;
const GITHUB_REPO_IN_TEXT_RE =
	/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)/gi;
const GIT_SUFFIX_RE = /\.git$/i;
const ONE_SPACE_RE = / /g;
const NON_SLUG_RE = /[^a-z0-9]+/g;
const HYPHEN_RE = /-/g;
const TOKEN_BEFORE_RE = /(\S+)\s+$/u;
const SENTENCE_END_RE = /(?:^|[.!?:;])$/u;
const TITLE_WORD_RE = /^\p{Lu}\p{Ll}+$/u;
const VERSION_TOKEN_RE = /^[\p{L}\p{N}.-]*\p{N}[\p{L}\p{N}]*$/u;
const NAME_WORD_AFTER_RE = /^\s+(\p{Lu}\p{Ll}+|\p{Lu}{2,})(?![\p{L}\p{N}])/u;
const QUOTE_BEFORE_RE = /(?:^|[\s(])['"‘“]$/u;
const QUOTE_AFTER_RE = /^['"’”](?![\p{L}\p{N}])/u;

/** Words after a product name that do not make it a longer name. */
const NAME_SUFFIXES = new Set(["API", "SDK", "CLI", "MCP", "IDE", "UI", "App"]);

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

/**
 * Words and product terms too common to mean one entry when a story says
 * them. An entry with such a name is linked only through its URL. Model
 * family names are here too: "Llama" in a story is Meta's model, not a
 * tool of that name.
 */
const COMMON_NAMES = new Set(
	"about agent agents ai always and android api app apple apps assistant audio auto backend base basic blocks board book bot bots browser build builder canvas card chat chart charts check claude clean cli client cloud code coder coding command commit compose computer context copilot core craft cursor dash dashboard data deep design desktop diff docs draft drive edge editor engine eval evals event express fast file files flow focus for form forms frame free gemini git glass graph grid guard hook hooks image index inbox infinite input kit lab labs lens light line link live llama local loop magic mail map maps markdown memory mesh meta mind mini mobile model models modern motion my native network new next node note notes notion open orbit page pages pilot pixel plan play plus pocket portal prompt prompts proxy pulse python query radar react record relay remote research review robot router rust scan scout screen sdk script search server shell shift signal sketch skill skills slack smart snap space spark speech stack stage start state stream studio style sync table task tasks term terminal test text the theme think thread tools trace track turbo type ui update use vector video view vision voice vault watch wave web whisper widget window work workflow workspace write writer".split(
		" "
	)
);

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

interface NameMatcher {
	/** Global, so every place the name is written can be looked at. */
	pattern: RegExp;
	/** A one word name, checked for being part of a longer name. */
	single: boolean;
	/** All lower case names ("remark") are plain words in a summary. */
	titleOnly: boolean;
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

function letters(value: string): number {
	return value.match(LETTER_RE)?.length ?? 0;
}

function escapeRegExp(value: string): string {
	return value.replace(ESCAPE_RE, "\\$&");
}

function nameKey(name: string): string {
	return name.trim().replace(SPACE_RE, " ").toLowerCase();
}

/**
 * Number of stories that write each word in lower case. Product names are
 * written with their capitals, so a name found here often is a plain word.
 */
export function lowerCaseWordCounts(
	texts: Iterable<string>
): Map<string, number> {
	const counts = new Map<string, number>();
	for (const text of texts) {
		for (const word of new Set(text.match(WORDS_RE) ?? [])) {
			if (LOWER_WORD_RE.test(word)) {
				counts.set(word, (counts.get(word) ?? 0) + 1);
			}
		}
	}
	return counts;
}

/** Whether a name is specific enough to be matched in prose at all. */
export function isDistinctiveName(
	name: string,
	wordCounts: ReadonlyMap<string, number> = new Map()
): boolean {
	const trimmed = name.trim();
	if (letters(trimmed) < MIN_NAME_LETTERS) {
		return false;
	}
	const words = trimmed.toLowerCase().split(SPACE_RE);
	// A name made only of common words, like "Code Review", means nothing alone.
	if (words.every((word) => COMMON_NAMES.has(word))) {
		return false;
	}
	if (!ONE_WORD_RE.test(trimmed)) {
		return true;
	}
	return (wordCounts.get(trimmed.toLowerCase()) ?? 0) < COMMON_IN_STORIES;
}

function nameMatcher(name: string): NameMatcher {
	const trimmed = name.trim().replace(SPACE_RE, " ");
	const single = ONE_WORD_RE.test(trimmed);
	const lower = LOWER_WORD_RE.test(trimmed);
	const end = `(?!${WORD_CHAR}|\\.\\p{N})`;
	// Names with digits or marks ("Kimi K3", "Next.js") are specific enough
	// to match in any case, and so are inner capitals ("MiMo").
	if (
		!LETTERS_AND_SPACES_RE.test(trimmed) ||
		(single && UPPER_RE.test(trimmed.slice(1)) && !UPPER_WORD_RE.test(trimmed))
	) {
		const body = escapeRegExp(trimmed).replace(ONE_SPACE_RE, "\\s+");
		return {
			pattern: new RegExp(`(?<!${WORD_CHAR})${body}${end}`, "giu"),
			single,
			titleOnly: false,
		};
	}
	// Plain words must appear as written ("Model Context Protocol", "PAUL"),
	// or capitalized at the start of a sentence ("Voxtype"), so prose like
	// "a chat UI" does not match "Chat UI". An all lower case name
	// ("remark") is a plain word in a summary and capitalized it is someone
	// else ("Moonshot" is not "moonshot"), so it counts only as written in a
	// title.
	const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
	const forms = lower ? [trimmed] : [...new Set([trimmed, capitalized])];
	const body = forms
		.map((form) => escapeRegExp(form).replace(ONE_SPACE_RE, "\\s+"))
		.join("|");
	return {
		pattern: new RegExp(`(?<!${WORD_CHAR})(?:${body})${end}`, "gu"),
		single,
		titleOnly: lower,
	};
}

/**
 * Whether the name at `index` is a part of a longer name: after a version
 * ("Gemini 4 Hydrogen", "GPT-5.3 Instant") or another capitalized word that
 * does not start the sentence ("Parakeet Redux"), or before a capitalized
 * word ("Moonshot AI").
 */
function partOfLongerName(text: string, index: number, length: number) {
	const before = text.slice(0, index);
	const previous = TOKEN_BEFORE_RE.exec(before);
	if (previous?.[1]) {
		const token = previous[1];
		const startsSentence = SENTENCE_END_RE.test(
			before.slice(0, previous.index).trimEnd()
		);
		if (VERSION_TOKEN_RE.test(token)) {
			return true;
		}
		if (TITLE_WORD_RE.test(token) && !startsSentence) {
			return true;
		}
	}
	const next = NAME_WORD_AFTER_RE.exec(text.slice(index + length));
	return Boolean(next?.[1] && !NAME_SUFFIXES.has(next[1]));
}

/**
 * Whether the name at `index` is written in quotes as a word of its own
 * ("tests 'Harbor' app"): news puts a code name or a new, unknown product in
 * quotes, so a one word name there is someone else's, not the catalog's.
 */
function quotedName(text: string, index: number, length: number): boolean {
	const before = text.slice(Math.max(0, index - 2), index);
	const after = text.slice(index + length, index + length + 2);
	return QUOTE_BEFORE_RE.test(before) && QUOTE_AFTER_RE.test(after);
}

function nameFound(matcher: NameMatcher, text: string): boolean {
	for (const match of text.matchAll(matcher.pattern)) {
		const index = match.index ?? 0;
		const length = match[0].length;
		if (
			!(
				matcher.single &&
				(partOfLongerName(text, index, length) ||
					quotedName(text, index, length))
			)
		) {
			return true;
		}
	}
	return false;
}

/** Whether a one word name is written in quotes anywhere in the text. */
function nameQuoted(matcher: NameMatcher, text: string): boolean {
	if (!matcher.single) {
		return false;
	}
	for (const match of text.matchAll(matcher.pattern)) {
		if (quotedName(text, match.index ?? 0, match[0].length)) {
			return true;
		}
	}
	return false;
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

export interface NewsRelatedOptions {
	dryRun?: boolean;
	limit?: number;
}

export interface NewsRelatedResult {
	changed: number;
	items: number;
	linked: number;
	links: number;
	seconds: number;
	[key: string]: number;
}

function sameIds(a: readonly unknown[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((id, i) => String(id) === b[i]);
}

type StoryRow = RelatedStory & { _id: unknown; relatedEntries?: unknown[] };

/**
 * Bulk stage: links published news items to the published entries they
 * are about, newest first. Each run recomputes the links from the current
 * catalog, so new entries reach older stories too; `--dry-run` logs the
 * links without writing them. All published stories are read even with
 * `--limit`, because the plain word check counts words across all of them.
 */
export async function runNewsRelated(
	deps: PipelineDeps,
	options: NewsRelatedOptions = {}
): Promise<NewsRelatedResult> {
	await deps.connect();
	const { Entry, News } = deps.models;
	const started = Date.now();
	const entries: RelatedEntry[] = await Entry.find({
		status: "published",
		kind: { $ne: "component" },
	})
		.select({ name: 1, slug: 1, kind: 1, homepageUrl: 1, repoUrl: 1 })
		.lean();
	const stories: StoryRow[] = await News.find({ status: "published" })
		.select({ title: 1, summary: 1, sourceUrl: 1, relatedEntries: 1 })
		.sort({ postedAt: -1, _id: -1 })
		.lean();
	const index = buildRelatedIndex(
		entries,
		stories.map((story) => `${story.title}\n${story.summary ?? ""}`)
	);
	const names = new Map(
		entries.map((entry) => [String(entry._id), entry.name])
	);
	const rows = options.limit ? stories.slice(0, options.limit) : stories;
	const stats: NewsRelatedResult = {
		items: rows.length,
		linked: 0,
		links: 0,
		changed: 0,
		seconds: 0,
	};
	for (const row of rows) {
		const matches = relatedMatchesOf(index, row);
		const related = matches.map((match) => match.id);
		if (matches.length > 0) {
			stats.linked++;
			stats.links += matches.length;
			for (const match of matches) {
				stats[`via:${match.via}`] = (stats[`via:${match.via}`] ?? 0) + 1;
			}
			deps.log(
				`news-related: ${String(row._id)} "${row.title.slice(0, 80)}" -> ${matches
					.map((match) => `${names.get(match.id) ?? match.id} (${match.via})`)
					.join(", ")}`
			);
		}
		if (sameIds(row.relatedEntries ?? [], related)) {
			continue;
		}
		stats.changed++;
		if (!options.dryRun) {
			await News.updateOne(
				{ _id: row._id },
				{ $set: { relatedEntries: related } }
			);
		}
	}
	stats.seconds = (Date.now() - started) / 1000;
	return stats;
}
