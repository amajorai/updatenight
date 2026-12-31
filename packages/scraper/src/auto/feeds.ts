/**
 * The news feeds the automatic scrape reads, and how their items become
 * source messages of kind "feed". Pure: the fetching is in news-step.ts.
 */
import { storyOutlet } from "@updatenight/types/story-match";
import { canonicalizeUrl } from "../bulk/canonical-url.ts";
import type { SourceMessage } from "../bulk/shares.ts";
import type { FeedItem } from "./feed-parse.ts";

export interface NewsFeed {
	/** Shown as the source of a story until the model names one. */
	name: string;
	/** Lower-case id; the row's channel is "feed-<slug>". */
	slug: string;
	url: string;
}

/** Channel names of feed rows start with this. */
export const FEED_CHANNEL_PREFIX = "feed-";

/**
 * Feeds about AI and developer tools, each checked to answer with dated
 * items, newest first. AUTO_SCRAPE_NEWS_FEEDS adds more.
 */
export const DEFAULT_NEWS_FEEDS: readonly NewsFeed[] = [
	{
		name: "TechCrunch",
		slug: "techcrunch",
		url: "https://techcrunch.com/category/artificial-intelligence/feed/",
	},
	{
		name: "The Verge",
		slug: "the-verge",
		url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
	},
	{
		name: "Ars Technica",
		slug: "ars-technica",
		url: "https://arstechnica.com/ai/feed/",
	},
	{
		name: "The Decoder",
		slug: "the-decoder",
		url: "https://the-decoder.com/feed/",
	},
	{
		name: "MIT Technology Review",
		slug: "mit-technology-review",
		url: "https://www.technologyreview.com/topic/artificial-intelligence/feed",
	},
	{ name: "OpenAI", slug: "openai", url: "https://openai.com/news/rss.xml" },
	{
		name: "Google",
		slug: "google-ai",
		url: "https://blog.google/technology/ai/rss/",
	},
	{
		name: "Google DeepMind",
		slug: "google-deepmind",
		url: "https://deepmind.google/blog/rss.xml",
	},
	{
		name: "Hugging Face",
		slug: "hugging-face",
		url: "https://huggingface.co/blog/feed.xml",
	},
	{ name: "GitHub", slug: "github-blog", url: "https://github.blog/feed/" },
	{
		name: "GitHub Changelog",
		slug: "github-changelog",
		url: "https://github.blog/changelog/feed/",
	},
	{ name: "Vercel", slug: "vercel", url: "https://vercel.com/atom" },
	{
		name: "Cloudflare",
		slug: "cloudflare",
		url: "https://blog.cloudflare.com/rss/",
	},
	{
		name: "Simon Willison",
		slug: "simon-willison",
		url: "https://simonwillison.net/atom/everything/",
	},
	{
		name: "Latent Space",
		slug: "latent-space",
		url: "https://www.latent.space/feed",
	},
];

/** Stories of one feed taken per run, newest first. */
export const NEWS_PER_FEED = 8;
/** A story older than this is not news any more. */
export const NEWS_MAX_AGE_DAYS = 3;
/** Share of title words two stories have in common to count as one story. */
const SAME_STORY = 0.6;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Pages of a feed that are not news: customer stories, jobs, events. */
const NOT_NEWS_PATH_RE =
	/\/(customer-stories|customers|careers|jobs|events|webinars?|podcasts?)\//i;
const WWW_RE = /^www\./;
const NOT_SLUG_RE = /[^a-z0-9]+/g;
const SLUG_EDGES_RE = /^-+|-+$/g;
const NOT_WORD_RE = /[^a-z0-9]+/g;
const MIN_WORD = 3;
/** Numbers and versions: "4.5", the 3 of "qwen3", the 50 of "$50M". */
const NUMBER_RE = /\d+(?:\.\d+)*/g;
const ONLY_DIGITS_RE = /^\d+$/;
/** Marks a number among the words of a title. */
const NUMBER_MARK = "#";

const FILLER_WORDS = new Set([
	"and",
	"are",
	"availability",
	"available",
	"for",
	"from",
	"general",
	"generally",
	"has",
	"have",
	"how",
	"into",
	"its",
	"new",
	"now",
	"preview",
	"public",
	"that",
	"the",
	"this",
	"what",
	"why",
	"will",
	"with",
	"you",
	"your",
]);

/** A feed for an address of AUTO_SCRAPE_NEWS_FEEDS, or null when it is not https. */
export function feedFromUrl(value: string): NewsFeed | null {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return null;
	}
	if (url.protocol !== "https:" || url.username || url.password) {
		return null;
	}
	const host = url.hostname.replace(WWW_RE, "");
	const slug = host
		.toLowerCase()
		.replace(NOT_SLUG_RE, "-")
		.replace(SLUG_EDGES_RE, "");
	return slug ? { name: host, slug, url: url.href } : null;
}

/**
 * The stories of one feed worth a look: dated within NEWS_MAX_AGE_DAYS and
 * not in the future, not a customer story, job or event page, newest
 * first, at most NEWS_PER_FEED. A story without a date is left out: its
 * age is unknown.
 */
export function freshItems(items: readonly FeedItem[], now: Date): FeedItem[] {
	const oldest = now.getTime() - NEWS_MAX_AGE_DAYS * DAY_MS;
	const newest = now.getTime() + DAY_MS;
	return items
		.filter((item) => {
			const time = item.publishedAt?.getTime();
			return (
				time !== undefined &&
				time >= oldest &&
				time <= newest &&
				!NOT_NEWS_PATH_RE.test(new URL(item.url).pathname)
			);
		})
		.sort(
			(a, b) =>
				(b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0)
		)
		.slice(0, NEWS_PER_FEED);
}

/** The words of a title that carry the story, and its numbers, marked. */
export function titleWords(title: string): Set<string> {
	const lower = title.toLowerCase();
	const words = lower
		.replace(NOT_WORD_RE, " ")
		.split(" ")
		.filter(
			(word) =>
				word.length >= MIN_WORD &&
				!FILLER_WORDS.has(word) &&
				!ONLY_DIGITS_RE.test(word)
		);
	const numbers = lower.match(NUMBER_RE) ?? [];
	return new Set([
		...words,
		...numbers.map((number) => `${NUMBER_MARK}${number}`),
	]);
}

function countShared(a: Set<string>, b: Set<string>): number {
	return [...a].filter((word) => b.has(word)).length;
}

function splitNumbers(all: Set<string>): {
	numbers: Set<string>;
	words: Set<string>;
} {
	const numbers = new Set<string>();
	const words = new Set<string>();
	for (const word of all) {
		(word.startsWith(NUMBER_MARK) ? numbers : words).add(word);
	}
	return { numbers, words };
}

/**
 * Whether two titles tell the same story: most of their words are shared.
 * Titles that both name numbers and share none are about two versions.
 */
export function sameStory(a: Set<string>, b: Set<string>): boolean {
	const one = splitNumbers(a);
	const two = splitNumbers(b);
	if (
		one.numbers.size > 0 &&
		two.numbers.size > 0 &&
		countShared(one.numbers, two.numbers) === 0
	) {
		return false;
	}
	const shared = countShared(one.words, two.words);
	return (
		shared >= 3 &&
		shared / Math.min(one.words.size, two.words.size) >= SAME_STORY
	);
}

export interface FeedStory {
	feed: NewsFeed;
	item: FeedItem;
}

/** A story stored on an earlier run. */
export interface KnownStory {
	title: string;
	url: string;
}

interface SeenStory {
	outlet: string;
	url: string;
	words: Set<string>;
}

function toSeen({ title, url }: KnownStory): SeenStory {
	const address = canonicalizeUrl(url) ?? url;
	return {
		outlet: storyOutlet(address),
		url: address,
		words: titleWords(title),
	};
}

/**
 * Whether a story was already told. One outlet does not tell a story twice
 * in a few days, so two of its pages with similar titles ("X now available
 * on Y", then "X now available on Z in Y") are two announcements.
 */
function isRepeat(own: SeenStory, other: SeenStory): boolean {
	if (own.url === other.url) {
		return true;
	}
	return own.outlet !== other.outlet && sameStory(own.words, other.words);
}

/**
 * Drops a story when an earlier one in the list, or one of `known` (stored
 * on earlier runs), tells the same thing. The list is read oldest first, so
 * the first outlet to report keeps the story.
 */
export function dropRepeats(
	stories: readonly FeedStory[],
	known: readonly KnownStory[] = []
): { dropped: FeedStory[]; kept: FeedStory[]; repeats: number } {
	const seen = known.map(toSeen);
	const kept: FeedStory[] = [];
	const dropped: FeedStory[] = [];
	const oldestFirst = [...stories].sort(
		(a, b) =>
			(a.item.publishedAt?.getTime() ?? 0) -
			(b.item.publishedAt?.getTime() ?? 0)
	);
	for (const story of oldestFirst) {
		const own = toSeen(story.item);
		if (seen.some((other) => isRepeat(own, other))) {
			dropped.push(story);
			continue;
		}
		seen.push(own);
		kept.push(story);
	}
	return { dropped, kept, repeats: dropped.length };
}

/** One source message per story. `onlyUrl` keeps links in the summary out. */
export function storyToSource(story: FeedStory, now: Date): SourceMessage {
	const { feed, item } = story;
	return {
		kind: "feed",
		id: `feed:${feed.slug}:${item.url}`,
		channelName: `${FEED_CHANNEL_PREFIX}${feed.slug}`,
		date: item.publishedAt ?? now,
		text: [item.title, item.summary].filter(Boolean).join("\n"),
		embeds: [
			{
				title: item.title,
				description: item.summary,
				siteName: feed.name,
				url: item.url,
			},
		],
		onlyUrl: item.url,
	};
}
