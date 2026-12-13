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

/**
 * Sent by a post's reply button on a page with the composer dock: bring the
 * dock up, answering that post. Its detail is a ReplyRequest.
 */
export const REPLY_EVENT = "un:reply";

/** The post a reply button asks the dock to answer. */
export interface ReplyRequest {
	/** Its author's handle, for the "Replying to @name" chip. */
	handle: string;
	id: string;
}

/** Ask the dock to answer a post. */
export function requestReply(request: ReplyRequest): void {
	window.dispatchEvent(
		new CustomEvent<ReplyRequest>(REPLY_EVENT, { detail: request })
	);
}

/** The post a REPLY_EVENT asks to answer, or null for a bare event. */
export function replyRequestOf(event: Event): ReplyRequest | null {
	const detail = (event as CustomEvent<unknown>).detail as ReplyRequest | null;
	if (
		typeof detail === "object" &&
		detail !== null &&
		typeof detail.id === "string" &&
		typeof detail.handle === "string"
	) {
		return { handle: detail.handle, id: detail.id };
	}
	return null;
}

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

/**
 * A reply the viewer sent to one of the replies in the list: it shows among
 * that reply's first answers. An answer to an answer lives on the answer's
 * page, so the list only counts it there.
 */
export function withSentAnswer(
	page: ThreadRepliesPage,
	post: CommunityPost
): ThreadRepliesPage {
	let changed = false;
	const items = page.items.map((item) => {
		if (item.post.id === post.replyToId) {
			if (item.preview.some((answer) => answer.id === post.id)) {
				return item;
			}
			changed = true;
			return {
				...item,
				post: { ...item.post, replyCount: item.post.replyCount + 1 },
				preview: [...item.preview, post],
			};
		}
		const answered = item.preview.findIndex(
			(answer) => answer.id === post.replyToId
		);
		if (answered === -1) {
			return item;
		}
		changed = true;
		return {
			...item,
			preview: item.preview.map((answer, index) =>
				index === answered
					? { ...answer, replyCount: answer.replyCount + 1 }
					: answer
			),
		};
	});
	return changed ? { ...page, items } : page;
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
