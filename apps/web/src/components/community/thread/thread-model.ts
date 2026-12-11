import type {
	CommunityPost,
	ReplyTarget,
	ThreadRepliesPage,
	ThreadReply,
} from "@updatenight/types";

/**
 * The rules of a thread as the pages show it: where a post lives, what its
 * buttons say, and how a page of replies grows as more load or one is sent.
 * A reply is a post, so every row here is a CommunityPost.
 */

/** The page of one post, and of one reply. */
export function postPath(id: string): string {
	return `/posts/${id}`;
}

/** Sent by the reply button of the focused post: bring the reply box up. */
export const REPLY_EVENT = "un:reply";

/** Where the replies of a news story or catalog entry start on its page. */
export const REPLIES_ID = "replies";

/** The thin line from a post's picture down to the next post. */
export const THREAD_LINE =
	"mt-1.5 -mb-2 w-0.5 flex-1 rounded-full bg-foreground/12";

/** The sign-in page, back to `path` after. */
export function loginHref(path: string): string {
	return `/login?redirect=${encodeURIComponent(path)}`;
}

/** "Show 1 more reply", "Show 4 more replies". */
export function moreRepliesLabel(count: number): string {
	return `Show ${count} more ${count === 1 ? "reply" : "replies"}`;
}

/** What the API takes to answer a post or an item. */
export type ReplyTo = { replyToId: string } | { target: ReplyTarget };

/** The reply the viewer just sent, as the end of the list shows it. */
export function withSentReply(
	page: ThreadRepliesPage,
	post: CommunityPost
): ThreadRepliesPage {
	if (page.items.some((item) => item.post.id === post.id)) {
		return page;
	}
	const sent: ThreadReply = { moreReplies: 0, post, preview: [] };
	return { ...page, items: [...page.items, sent], total: page.total + 1 };
}

/** The next page of replies after the ones shown, without repeats. */
export function withNextPage(
	page: ThreadRepliesPage,
	next: ThreadRepliesPage
): ThreadRepliesPage {
	const shown = new Set(page.items.map((item) => item.post.id));
	return {
		...next,
		items: [
			...page.items,
			...next.items.filter((item) => !shown.has(item.post.id)),
		],
		total: Math.max(next.total, page.total),
	};
}

/** Replies not shown yet; a reply sent here counts as shown. */
export function repliesLeft(page: ThreadRepliesPage): number {
	return Math.max(0, page.total - page.items.length);
}

/** The page to ask for next, from what the list already holds. */
export function nextPageNumber(page: ThreadRepliesPage): number {
	return Math.floor(page.items.length / Math.max(1, page.limit)) + 1;
}

/** A page of replies with nothing in it. */
export function emptyRepliesPage(limit = 20): ThreadRepliesPage {
	return { items: [], limit, page: 1, total: 0 };
}

const MARKDOWN_MARKS = /[*_~`>#]+/g;
const LINK = /\[([^\]]*)\]\([^)]*\)/g;
const SPACE = /\s+/g;

/** One line of a post's words, for a title, a description or a share card. */
export function postExcerpt(body: string, max = 140): string {
	const line = body
		.replace(LINK, "$1")
		.replace(MARKDOWN_MARKS, "")
		.replace(SPACE, " ")
		.trim();
	if (line.length <= max) {
		return line;
	}
	const cut = line.slice(0, max - 3);
	const space = cut.lastIndexOf(" ");
	return `${space > max / 2 ? cut.slice(0, space) : cut}...`;
}

interface Tap {
	time: number;
	x: number;
	y: number;
}

/** Two taps this close in time and place are a double tap. */
export function isDoubleTap(first: Tap | null, second: Tap): boolean {
	if (!first) {
		return false;
	}
	return (
		second.time - first.time <= 300 &&
		Math.hypot(second.x - first.x, second.y - first.y) <= 32
	);
}
