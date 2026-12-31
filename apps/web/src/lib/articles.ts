/*
 * The rules of long-form articles on the web, kept apart from React so they
 * can be tested on their own: where an article lives, how its editor saves,
 * and what the reader is told when a request fails.
 */

import {
	ARTICLE_DRAFT_MAX_COUNT,
	ARTICLE_MAX_LENGTH,
	type ArticleContent,
	type ArticleForEditing,
	type CommunityPost,
} from "@updatenight/types";
import { postPath } from "@/src/components/community/thread/thread-model";
import { ApiError, isOfflineError } from "@/src/lib/api-error";

/** The page where a new article is written. */
export const NEW_ARTICLE_PATH = "/articles/new";
/** The list of the articles its reader has not finished. */
export const ARTICLE_DRAFTS_PATH = "/articles/drafts";
/** Your own page, with the sheet open that makes or changes the profile. */
export const PROFILE_SETUP_PATH = "/people/me?sheet=edit";

/** The page of a published article. */
export function articlePath(id: string): string {
	return `/articles/${id}`;
}

/** The editor of an article, for its writer. */
export function articleEditPath(id: string): string {
	return `/articles/${id}/edit`;
}

/** The page of a post: an article has its own, any other post its thread. */
export function postPagePath(
	post: Pick<CommunityPost, "article" | "id">
): string {
	return post.article ? articlePath(post.id) : postPath(post.id);
}

const ARTICLE_ID = /^[a-f\d]{24}$/i;
const EDIT_PATH = /^\/articles\/([a-f\d]{24})\/edit\/?$/i;

export function isArticleId(value: string): boolean {
	return ARTICLE_ID.test(value);
}

/** The article an editor address belongs to, or null for any other address. */
export function articleOfEditPath(pathname: string): string | null {
	return EDIT_PATH.exec(pathname)?.[1]?.toLowerCase() ?? null;
}

const ID_BYTES = 12;

/**
 * The id of a new article, made here so that sending it twice never makes
 * two. The API takes 24 hexadecimal characters.
 */
export function newArticleId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(ID_BYTES));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
		""
	);
}

export const ARTICLE_DRAFTS_API = "/api/community/articles/drafts";

export function articleDraftApi(id: string): string {
	return `/api/community/articles/${id}/draft`;
}

export function articlePublishApi(id: string): string {
	return `/api/community/articles/${id}/publish`;
}

/**
 * Which editor sends the words, the version of the text it started from, and
 * whether it changes an article that is out.
 */
export function withOrigin(
	path: string,
	{
		base,
		editor,
		published = false,
	}: { base: string | null; editor: string; published?: boolean }
): string {
	const query = new URLSearchParams({ base: base ?? "", editor });
	if (published) {
		query.set("published", "1");
	}
	return `${path}?${query}`;
}

/** The version an editor starts from, or null for an article without one. */
export function versionOf(article: ArticleForEditing): string | null {
	return article.version ?? article.savedAt;
}

const IMAGE_LINK_MAX = 2048;

/** A link the site can show as a picture: https, as the API asks too. */
export function isImageLink(value: string): boolean {
	if (value.length > IMAGE_LINK_MAX) {
		return false;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" && !url.username && !url.password;
	} catch {
		return false;
	}
}

/** Nothing is written yet, so there is nothing to keep. */
export function isEmptyArticle(content: ArticleContent): boolean {
	return !(content.title.trim() || content.markdown.trim() || content.cover);
}

export function sameArticle(one: ArticleContent, other: ArticleContent) {
	return (
		one.title === other.title &&
		one.markdown === other.markdown &&
		one.cover === other.cover &&
		(one.allowReactions ?? true) === (other.allowReactions ?? true)
	);
}

/** Why the article cannot go out yet, or null when it can. */
export function notReadyToPublish(content: ArticleContent): string | null {
	if (!content.title.trim()) {
		return "Give the article a title first.";
	}
	if (!content.markdown.trim()) {
		return "Write the article first.";
	}
	return tooLong(content);
}

/** Said when the text is over the limit, else null. */
export function tooLong(content: ArticleContent): string | null {
	const over = content.markdown.length - ARTICLE_MAX_LENGTH;
	if (over <= 0) {
		return null;
	}
	const limit = ARTICLE_MAX_LENGTH.toLocaleString("en-US");
	return `The article is ${over.toLocaleString("en-US")} characters over the limit of ${limit}.`;
}

/** The draft goes out this long after the last change. */
const SAVE_PAUSE_MS = 3000;
/** Never more often than this: the API takes 120 saves an hour. */
const SAVE_GAP_MS = 31_000;

/** How long to wait with the next save, given when the last one went out. */
export function saveDelay(lastSentAt: number | null, now: number): number {
	const gap = lastSentAt === null ? 0 : lastSentAt + SAVE_GAP_MS - now;
	return Math.max(SAVE_PAUSE_MS, gap);
}

const HTTP_BAD_REQUEST = 400;
export const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;

const FAILED = {
	delete: "The draft could not be deleted. Try again.",
	load: "This did not load.",
	publish: "The article could not be published. Try again.",
	save: "Your changes are not saved.",
} as const;

export type ArticleAction = keyof typeof FAILED;

/** What went wrong and, when there is one, the page that solves it. */
export interface ArticleProblem {
	link?: { href: string; label: string };
	text: string;
}

function publishProblem(status: number): ArticleProblem | null {
	if (status === HTTP_CONFLICT) {
		return {
			link: { href: PROFILE_SETUP_PATH, label: "Open your profile" },
			text: "You need a public profile to publish. Your draft is kept.",
		};
	}
	if (status === HTTP_FORBIDDEN) {
		return { text: "A moderator hid this article, so it cannot be changed." };
	}
	return null;
}

function saveProblem(status: number): ArticleProblem | null {
	return status === HTTP_CONFLICT
		? {
				link: { href: ARTICLE_DRAFTS_PATH, label: "See your drafts" },
				text: `You have ${ARTICLE_DRAFT_MAX_COUNT} article drafts. Delete one to save this one.`,
			}
		: null;
}

/** Plain words for an article request that failed. */
export function articleProblem(
	error: unknown,
	action: ArticleAction
): ArticleProblem {
	if (isOfflineError(error) && error instanceof Error) {
		return { text: error.message };
	}
	const status = error instanceof ApiError ? error.status : 0;
	const special =
		(action === "publish" && publishProblem(status)) ||
		(action === "save" && saveProblem(status));
	if (special) {
		return special;
	}
	if (status === HTTP_TOO_MANY) {
		return { text: "That was a lot in a short time. Try again later." };
	}
	if (status === HTTP_NOT_FOUND && action !== "load") {
		return { text: "This article was deleted, so it cannot be changed." };
	}
	if (status === HTTP_BAD_REQUEST) {
		return { text: "Check the title, the cover and the text, then try again." };
	}
	return { text: FAILED[action] };
}

/** True for a failure that can pass by itself, so the save is tried again. */
export function canPass(error: unknown): boolean {
	return !(error instanceof ApiError) || error.status >= 500;
}

/**
 * The text the account has, when another page saved or published it after
 * this one was opened. Null for any other failure.
 */
export function newerArticle(error: unknown): ArticleForEditing | null {
	if (!(error instanceof ApiError && error.status === HTTP_CONFLICT)) {
		return null;
	}
	const body = error.body as { newer?: ArticleForEditing } | null | undefined;
	return body?.newer ?? null;
}

export function isUnauthorized(error: unknown): boolean {
	return error instanceof ApiError && error.status === HTTP_UNAUTHORIZED;
}

/** "5 min read". */
export function readingTime(minutes: number): string {
	return `${minutes} min read`;
}
