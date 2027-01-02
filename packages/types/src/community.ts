import type { ArticleCard } from "./article.ts";
import type { PostReaction } from "./reactions.ts";

export const BUILDER_ACCOUNT_TYPES = ["builder", "employer"] as const;
export const BUILD_PROJECT_TYPES = [
	"app",
	"tool",
	"website",
	"open-source",
] as const;
export const BUILD_COVER_STYLES = ["violet", "orange", "mint", "blue"] as const;
export const COMMUNITY_POST_TYPES = [
	"launch",
	"build-update",
	"discussion",
] as const;
export const BUILD_EVENT_TYPES = ["challenge", "hackathon", "meetup"] as const;

export type BuilderAccountType = (typeof BUILDER_ACCOUNT_TYPES)[number];
export type BuildProjectType = (typeof BUILD_PROJECT_TYPES)[number];
export type BuildCoverStyle = (typeof BUILD_COVER_STYLES)[number];
export type CommunityPostType = (typeof COMMUNITY_POST_TYPES)[number];
export type BuildEventType = (typeof BUILD_EVENT_TYPES)[number];

export interface CommunityAuthor {
	handle: string;
	name: string;
}

export interface PublicBuilderProfile {
	accountType: BuilderAccountType;
	bio: string;
	displayName: string;
	handle: string;
	headline: string;
	isPublic: boolean;
	location: string;
	/** The place picked for the world map; only in the owner's own answer. */
	mapPlace?: string;
	/** Whether the world map shows them; only in the owner's own answer. */
	onMap?: boolean;
	openToWork: boolean;
	projectCount?: number;
	skills: string[];
	websiteUrl?: string;
}

export interface ShowcaseProject {
	/** Only for the owner, on the project's own page: they may prove its domain. */
	canVerify?: boolean;
	category: string;
	coverStyle: BuildCoverStyle;
	createdAt: string;
	demoUrl?: string;
	description: string;
	id: string;
	/** Only for the owner, on the project's own page: they may rename it. */
	mine?: boolean;
	owner: CommunityAuthor;
	sourceUrl?: string;
	tagline: string;
	tags: string[];
	title: string;
	type: BuildProjectType;
	/** The proven domain of the website, and since when; left out without one. */
	verified?: { domain: string; since: string };
}

/** What a post is: one of the composer's kinds, or a reply in a thread. */
export type CommunityPostKind = CommunityPostType | "reply";

/** The longest draft kept: over the post limit, so nothing is cut off. */
export const POST_DRAFT_MAX_LENGTH = 10_000;
/** At most this many drafts are kept per account. */
export const POST_DRAFT_MAX_COUNT = 50;
/** As many photos as a post holds. */
export const POST_DRAFT_MAX_PHOTOS = 4;

/** A finished upload that belongs to a draft. */
export interface PostDraftPhoto {
	alt: string;
	id: string;
	/** The name of the picked file. */
	name: string;
	url: string;
}

/** A post saved with "Save draft", which only its writer can read. */
export interface SavedPostDraft {
	/** Set when people can react to the post once it is out. */
	allowReactions?: boolean;
	/** Made in the browser, so saving again never makes a second draft. */
	key: string;
	markdown: string;
	photos: PostDraftPhoto[];
	projectId: string | null;
	savedAt: string;
	type: CommunityPostType;
}

/** The automatic feed rows a thread can hang from. */
export const REPLY_TARGET_TYPES = ["news", "entry"] as const;
export type ReplyTargetType = (typeof REPLY_TARGET_TYPES)[number];

/** The news story or catalog entry a thread hangs from. */
export interface ReplyTarget {
	itemId: string;
	itemType: ReplyTargetType;
}

/** A photo on a post, with its size so its place is kept while it loads. */
export interface PostAttachment {
	alt: string;
	height: number;
	id: string;
	url: string;
	width: number;
}

export interface CommunityPost {
	/** Set when the post is a long-form article: the feed shows this card. */
	article?: ArticleCard;
	/** Its photos, up to four; left out when there are none. */
	attachments?: PostAttachment[];
	author: CommunityAuthor;
	body: string;
	createdAt: string;
	/** Set once it changed after its first minutes: its history has more. */
	edited?: { at: string; byModerator?: true };
	/**
	 * Why the post shows no content: its author deleted it but replies still
	 * hang from it, or it is hidden or gone. Only threads carry such posts.
	 */
	gone?: "deleted" | "unavailable";
	/**
	 * The automatic check hid the post until an admin has read it, and why.
	 * Only its author ever gets a post with this.
	 */
	held?: { reason: string };
	id: string;
	likeCount: number;
	liked: boolean;
	projectId?: string;
	/**
	 * The emoji reactions, in the order they were first used. Left out while
	 * the author has reactions off; a reply follows the first post of its thread.
	 */
	reactions?: PostReaction[];
	/** Direct replies to this post. */
	replyCount: number;
	/** The post this one answers; null for a post that starts a thread. */
	replyToId: string | null;
	/** The first post of the thread; null for a thread's first post. */
	rootId: string | null;
	tags: string[];
	/** The item a reply's thread hangs from, when it hangs from one. */
	target: ReplyTarget | null;
	type: CommunityPostKind;
	/** Opens of the post's page in all time; left out while there are none. */
	viewCount?: number;
}

/** A news story or catalog entry, as the head of its replies. */
export interface ThreadItem {
	/** The entry's kind (tool, MCP server, skill); entries only. */
	kind?: string;
	/** The item's own page on Update Night. */
	path: string;
	publishedAt?: string;
	/** The story's source, as a host name; news only. */
	source?: string;
	summary?: string;
	target: ReplyTarget;
	title: string;
}

/** A post as the feed lists it: with the one reply shown under it. */
export interface FeedPost extends CommunityPost {
	/** Its most liked direct reply, else the one with most answers, else the first. */
	topReply?: CommunityPost | null;
}

/** How a thread orders its direct replies. */
export const REPLY_SORTS = ["top", "newest"] as const;
export type ReplySort = (typeof REPLY_SORTS)[number];

/**
 * Which direct replies a thread lists: all, those of the people the reader
 * follows, or those the author of the post wrote or answered.
 */
export const REPLY_FILTERS = ["all", "following", "author"] as const;
export type ReplyFilter = (typeof REPLY_FILTERS)[number];

/** A direct reply in a thread, with the first answers under it. */
export interface ThreadReply {
	/** Answers under the reply, at any depth, not in `preview`. */
	moreReplies: number;
	post: CommunityPost;
	/**
	 * The oldest answers under the reply, at any depth: one or two from the
	 * server, more as the reader opens the group.
	 */
	preview: CommunityPost[];
}

/** One page of a post's (or an item's) direct replies, in `sort` order. */
export interface ThreadRepliesPage {
	items: ThreadReply[];
	limit: number;
	page: number;
	/** When the server read these; older servers leave it out. */
	readAt?: string;
	/**
	 * Which replies these are. A filter the thread or the reader cannot have
	 * comes back as all; older servers leave it out.
	 */
	show?: ReplyFilter;
	/** Top (the default) or newest first; older servers leave it out. */
	sort?: ReplySort;
	total: number;
}

/** More of the answers under one reply, oldest first. */
export interface ReplyAnswersPage {
	items: CommunityPost[];
	limit: number;
	offset: number;
	/** All the answers under the reply, at any depth. */
	total: number;
}

/** A post's own page: the chain above it, the post, its replies. */
export interface PostThreadResult {
	/** The posts above the focused one, the thread's first post first. */
	ancestors: CommunityPost[];
	/** The item the thread hangs from, when it hangs from one. */
	item: ThreadItem | null;
	post: CommunityPost;
	replies: ThreadRepliesPage;
}

/** An article's own page: its text and the thread of its post. */
export interface ArticlePageResult {
	markdown: string;
	thread: PostThreadResult;
}

/** The replies under a news story or catalog entry. */
export interface ItemRepliesResult {
	item: ThreadItem;
	replies: ThreadRepliesPage;
	/** Every reply under the item, at any depth; older servers leave it out. */
	replyCount?: number;
}

/** A reply as a profile lists it: under the post it answers. */
export interface ProfileReply {
	/** The item the reply answers, when it answers one directly. */
	item: ThreadItem | null;
	/** The post the reply answers; null when it answers an item. */
	parent: CommunityPost | null;
	reply: CommunityPost;
}

export interface BuildEvent {
	description: string;
	endsAt: string;
	id: string;
	joined: boolean;
	location: string;
	mode: "online" | "in-person";
	organizer: CommunityAuthor;
	participantCount: number;
	prize: string;
	registrationUrl?: string;
	startsAt: string;
	tags: string[];
	title: string;
	type: BuildEventType;
}

export interface PageResult<T> {
	items: T[];
	limit: number;
	page: number;
	total: number;
}

export interface BuilderPortfolioResult {
	profile: PublicBuilderProfile | null;
	projects: ShowcaseProject[];
}

/** UTC days in a row with a post on the feed; replies do not count. */
export interface PostingStreak {
	/** 0 once a whole day went by without a post. */
	current: number;
	longest: number;
	postedToday: boolean;
}

export interface PublicPersonResult {
	/** The person's latest articles. Older servers leave them out. */
	articles?: CommunityPost[];
	/** How much each tab holds in all. */
	counts: {
		articles?: number;
		posts: number;
		projects: number;
		replies: number;
	};
	/** The account picture, null when there is none. */
	image: string | null;
	/** The viewer's own page: then it shows even while hidden. */
	own: boolean;
	posts: CommunityPost[];
	profile: PublicBuilderProfile;
	projects: ShowcaseProject[];
	/** The person's latest replies, each under the post it answers. */
	replies: ProfileReply[];
	/** Older servers leave it out. */
	streak?: PostingStreak;
}

/** A person in the composer's quick search: never an email or a user id. */
export interface QuickSearchPerson {
	handle: string;
	image?: string | null;
	name: string;
}

/** A post in the composer's quick search, as a short excerpt. */
export interface QuickSearchPost {
	author: QuickSearchPerson;
	createdAt: string;
	excerpt: string;
	id: string;
}

/** A reply in the composer's quick search. */
export interface QuickSearchReply extends QuickSearchPost {
	/** First line of the post it answers, max 60 chars. */
	onTitle: string;
}

/** A catalog project in the composer's quick search. */
export interface QuickSearchProject {
	href: string;
	id: string;
	logo?: string | null;
	name: string;
	stars?: number;
}

/** The answer of GET /api/community/quick-search: at most 3 rows a group. */
export interface QuickSearchResult {
	people: QuickSearchPerson[];
	posts: QuickSearchPost[];
	projects: QuickSearchProject[];
	q: string;
	replies: QuickSearchReply[];
}
