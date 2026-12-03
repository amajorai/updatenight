export type NewsStatus = "draft" | "published";

export type NewsSourceKind =
	| "discord"
	| "telegram"
	| "github"
	| "text-paste"
	| "manual"
	| "agent"
	| "feed"
	| "trending";

/** The kinds of story a news item is filed under, in the order a page lists them. */
export const NEWS_CATEGORIES = [
	"launch",
	"research",
	"acquisition",
	"update",
	"deprecation",
	"funding",
	"community",
	"other",
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

/** Where the stored picture of a news item came from. */
export const NEWS_IMAGE_SOURCES = [
	"og",
	"twitter",
	"x-post",
	"youtube",
	"github-card",
] as const;

export type NewsImageSource = (typeof NEWS_IMAGE_SOURCES)[number];

/** Why a news item was checked for a picture and has none. */
export const NEWS_IMAGE_SKIPS = [
	"no-image",
	"logo",
	"too-small",
	"site-default",
	"not-image",
	"too-large",
	"fetch-failed",
	"x-post-without-media",
] as const;

export type NewsImageSkip = (typeof NEWS_IMAGE_SKIPS)[number];

/** The publisher profile of the outlet a story comes from. */
export interface NewsOutlet {
	logo?: string;
	name: string;
	slug: string;
}

export interface NewsItem {
	_id: string;
	category?: NewsCategory;
	/** Absolute https URL of the story's picture, a copy in our storage. */
	image?: string;
	ingestedAt: Date;
	/** Unset when the story's address names no outlet, or before it is linked. */
	outlet?: NewsOutlet;
	postedAt: Date;
	relatedEntries: string[];
	source: { kind: NewsSourceKind; ref?: string };
	sourceName: string;
	sourceUrl: string;
	status: NewsStatus;
	summary: string;
	title: string;
	topics: string[];
}
