import type { ItemOrigin } from "./origin.ts";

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
	// A picture inside the story's own text, after its og and twitter cards.
	"article",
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

/** What one piece of a story's media is. */
export const NEWS_MEDIA_KINDS = ["image", "video", "embed"] as const;

export type NewsMediaKind = (typeof NEWS_MEDIA_KINDS)[number];

/**
 * One picture or video of a news story, in the order the story shows them.
 * An image is our own stored copy. A video is a file the source serves
 * (mp4, webm or an HLS playlist). An embed is a player page the source is
 * on, such as a YouTube or Vimeo video, played in the provider's own frame.
 */
export interface NewsMedia {
	alt?: string;
	height?: number;
	kind: NewsMediaKind;
	/** The still shown before a video or an embed plays. */
	poster?: string;
	url: string;
	width?: number;
}

/** The publisher profile of the outlet a story comes from. */
export interface NewsOutlet {
	logo?: string;
	name: string;
	slug: string;
}

/** A second outlet's link to a story, listed as "Also covered by". */
export interface NewsExtraSource {
	name: string;
	postedAt?: Date | string;
	url: string;
}

/** One sentence of a compiled article. */
export interface NewsCompiledSentence {
	/** Places in the article's `sources` this sentence comes from. */
	sources: number[];
	text: string;
}

/**
 * An article of our own, written by AI from several sources of one story.
 * Lists carry only its `sources`; the story page carries all of it.
 */
export interface NewsCompiled {
	compiledAt?: Date | string;
	paragraphs?: { sentences: NewsCompiledSentence[] }[];
	sources: { name: string; url: string }[];
}

export interface NewsItem {
	_id: string;
	category?: NewsCategory;
	/** Set when AI compiled an article from several sources of this story. */
	compiled?: NewsCompiled;
	/**
	 * Other outlets that covered the same story, merged into this one so it
	 * shows once. Story page only.
	 */
	extraSources?: NewsExtraSource[];
	/** Absolute https URL of the story's picture, a copy in our storage. */
	image?: string;
	ingestedAt: Date;
	/**
	 * Every picture and video of the story, first one first. Unset on stories
	 * stored before stories had more than one; `image` is then the only one.
	 */
	media?: NewsMedia[];
	/**
	 * Public lists and the story page: "curated" when a person shared the
	 * story, "auto" when the news automation found it. `source` is never sent.
	 */
	origin?: ItemOrigin;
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
