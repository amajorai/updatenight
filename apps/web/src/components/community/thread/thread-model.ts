import {
	type CommunityPost,
	REPLY_FILTERS,
	type ReplyFilter,
	type ReplySort,
	type ReplyTarget,
	type ThreadRepliesPage,
	type ThreadReply,
} from "@updatenight/types";
import { cutText } from "@/src/lib/cut-text";
import { type GonePosts, groupWithoutSent } from "./thread-groups";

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

/** The line beside a reply's answers: it ends with the last of them. */
export const GROUP_LINE = "mt-1.5 w-0.5 flex-1 rounded-full bg-foreground/12";

/** The sign-in page, back to `path` after. */
export function loginHref(path: string): string {
	return `/login?redirect=${encodeURIComponent(path)}`;
}

/** The sign-up page, back to `path` after. */
export function signUpHref(path: string): string {
	return `/signup?redirect=${encodeURIComponent(path)}`;
}

/** "View 1 more reply", "View 4 more replies". */
export function moreRepliesLabel(count: number): string {
	return `View ${count} more ${count === 1 ? "reply" : "replies"}`;
}

/** Which replies a thread lists, and in what order. */
export interface ReplyView {
	show: ReplyFilter;
	sort: ReplySort;
}

/** The view a page's address asks for: all of them, Top first, by default. */
export function replyViewOf(query: {
	show?: unknown;
	sort?: unknown;
}): ReplyView {
	return {
		show: REPLY_FILTERS.find((filter) => filter === query.show) ?? "all",
		sort: query.sort === "newest" ? "newest" : "top",
	};
}

/** The same for the part of an address after the "?". */
export function replyViewOfSearch(search: string): ReplyView {
	return replyViewOf(Object.fromEntries(new URLSearchParams(search)));
}

/**
 * The address of `path` (which may carry a query and a #hash) in a view. The
 * usual view has the plain address.
 */
export function replyViewHref(path: string, { show, sort }: ReplyView): string {
	const [address = "", hash] = path.split("#");
	const [base = "", search] = address.split("?");
	const query = new URLSearchParams(search);
	query.delete("sort");
	query.delete("show");
	if (sort !== "top") {
		query.set("sort", sort);
	}
	if (show !== "all") {
		query.set("show", show);
	}
	const text = query.toString();
	return `${base}${text ? `?${text}` : ""}${hash ? `#${hash}` : ""}`;
}

/** What the API takes to answer a post or an item. */
export type ReplyTo = { replyToId: string } | { target: ReplyTarget };

/**
 * The replies the viewer sent here that the page does not hold yet, newest
 * first, ahead of the page: a reply just sent shows at the top.
 */
export function withSentReplies(
	page: ThreadRepliesPage,
	sent: CommunityPost[]
): ThreadRepliesPage {
	const shown = new Set(page.items.map((item) => item.post.id));
	const fresh: ThreadReply[] = sent
		.filter((post) => !shown.has(post.id))
		.reverse()
		.map((post) => ({ moreReplies: 0, post, preview: [] }));
	if (fresh.length === 0) {
		return page;
	}
	return {
		...page,
		items: [...fresh, ...page.items],
		total: page.total + fresh.length,
	};
}

/** The posts the server already had when it read a page at `readAt`. */
function sentBefore(sent: CommunityPost[], readAt?: string): CommunityPost[] {
	const read = readAt ? Date.parse(readAt) : 0;
	return sent.filter((post) => Date.parse(post.createdAt) <= read);
}

/** A page that arrived, each group without what the viewer sent into it. */
export function groupsWithoutSent(
	page: ThreadRepliesPage,
	sent: CommunityPost[],
	gone: GonePosts
): ThreadRepliesPage {
	const counted = sentBefore(sent, page.readAt);
	return {
		...page,
		items: page.items.map((reply) => groupWithoutSent(reply, counted, gone)),
	};
}

/**
 * The first page of a list, without the viewer's own replies the server
 * counts but does not show there: `withSentReplies` puts those on top, so
 * they are not left to load. `direct` are the ones in the list itself.
 */
export function firstPageWithoutSent(
	page: ThreadRepliesPage,
	{
		direct,
		gone,
		sent,
	}: { direct: CommunityPost[]; gone: GonePosts; sent: CommunityPost[] }
): ThreadRepliesPage {
	const shown = new Set(page.items.map((item) => item.post.id));
	const apart = sentBefore(direct, page.readAt).filter(
		(post) => !(shown.has(post.id) || gone.has(post.id))
	);
	return {
		...groupsWithoutSent(page, sent, gone),
		total: Math.max(page.items.length, page.total - apart.length),
	};
}

/**
 * The next page of replies after the ones shown, without repeats. The server
 * no longer counts the ones the viewer deleted or reported (`dropped`), and
 * does count the ones they sent. When its last page is in, nothing is left.
 */
export function withNextPage(
	page: ThreadRepliesPage,
	next: ThreadRepliesPage,
	{ dropped = 0, sent = [] }: { dropped?: number; sent?: CommunityPost[] } = {}
): ThreadRepliesPage {
	const shown = new Set(page.items.map((item) => item.post.id));
	const items = [
		...page.items,
		...next.items.filter((item) => !shown.has(item.post.id)),
	];
	if (isLastPage(next)) {
		return { ...next, items, total: items.length };
	}
	const held = new Set(items.map((item) => item.post.id));
	const apart = sent.filter((post) => !held.has(post.id)).length;
	return {
		...next,
		items,
		total: Math.max(items.length, next.total + dropped - apart),
	};
}

/** Whether the server has no replies after this page of them. */
export function isLastPage(page: ThreadRepliesPage): boolean {
	return page.items.length < page.limit || page.page * page.limit >= page.total;
}

/** Replies not shown yet; a reply sent here counts as shown. */
export function repliesLeft(page: ThreadRepliesPage): number {
	return Math.max(0, page.total - page.items.length);
}

/**
 * The page to ask for next, from what the list already holds. The ones the
 * viewer deleted or reported (`dropped`) no longer take a place there.
 */
export function nextPageNumber(page: ThreadRepliesPage, dropped = 0): number {
	const held = Math.max(0, page.items.length - dropped);
	return Math.floor(held / Math.max(1, page.limit)) + 1;
}

/**
 * Asks for pages after the ones shown until one brings something new: when
 * others replied meanwhile, a page can hold only what is on the screen.
 */
export async function loadNextPage({
	base,
	dropped,
	load,
	sent,
}: {
	base: ThreadRepliesPage;
	dropped: number;
	load: (page: number) => Promise<ThreadRepliesPage>;
	sent: CommunityPost[];
}): Promise<ThreadRepliesPage> {
	for (let at = nextPageNumber(base, dropped); ; at += 1) {
		const next = await load(at);
		const merged = withNextPage(base, next, { dropped, sent });
		if (merged.items.length > base.items.length || isLastPage(next)) {
			return merged;
		}
	}
}

/** A page of replies with nothing in it. */
export function emptyRepliesPage(limit = 20): ThreadRepliesPage {
	return { items: [], limit, page: 1, total: 0 };
}

const MARKDOWN_MARKS = /[*~`>]+/g;
// "# Title" is a heading, "#agents" is a tag and "C#" is a name.
const HEADING_MARKS = /^ {0,3}#{1,6}(?=\s|$)/gm;
// "_word_" is slanted, "snake_case" is a name.
const UNDERLINE_MARKS = /(^|[^\p{L}\p{N}_])_+|_+(?=[^\p{L}\p{N}_]|$)/gu;
const LINK = /\[([^\]]*)\]\([^)]*\)/g;
const SPACE = /\s+/g;
// "5 \* 3": a mark that was typed is saved behind a backslash.
const TYPED_MARK = /\\([\\*_~[\]>\-.)#])/g;
// Such a mark waits in a private code point while the styling is taken out.
const PRIVATE = /\p{Co}/gu;
const PRIVATE_FROM = 0xe0_00;
const ASCII = 0x80;

function holdMark(_: string, mark: string): string {
	return String.fromCharCode(PRIVATE_FROM + mark.charCodeAt(0));
}

function releaseMark(held: string): string {
	const code = held.charCodeAt(0) - PRIVATE_FROM;
	return code >= 0 && code < ASCII ? String.fromCharCode(code) : held;
}

/** One line of a post's words, for a title, a description or a share card. */
export function postExcerpt(body: string, max = 140): string {
	const line = body
		.replace(TYPED_MARK, holdMark)
		.replace(LINK, "$1")
		.replace(HEADING_MARKS, "")
		.replace(MARKDOWN_MARKS, "")
		.replace(UNDERLINE_MARKS, "$1")
		.replace(PRIVATE, releaseMark)
		.replace(SPACE, " ")
		.trim();
	if (line.length <= max) {
		return line;
	}
	const cut = cutText(line, max - 3);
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
