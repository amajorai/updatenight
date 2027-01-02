"use client";

import type {
	CommunityPost,
	ItemRepliesResult,
	ReplyFilter,
	ReplyTargetType,
	ThreadRepliesPage,
} from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { TabSlide } from "@/src/components/motion/tab-slide";
import { apiGet } from "@/src/lib/api";
import {
	type GoneWhy,
	gonePosts,
	moveReplyCount,
	postReplyCounts,
	sentReplies,
	useAllLiveState,
	useLiveState,
} from "@/src/lib/live-state";
import type { DockPlace } from "../../composer/composer-model";
import { FloatingComposer } from "../../composer/floating-composer";
import { RepliesHeading } from "./replies-heading";
import { NoReplies, RepliesFailed } from "./replies-notes";
import { MORE, ReplyRow } from "./reply-row";
import { postsAbove, replyShown } from "./thread-groups";
import {
	firstPageWithoutSent,
	groupsWithoutSent,
	loadNextPage,
	moreRepliesLabel,
	type ReplyView,
	repliesLeft,
	replyViewHref,
	withSentReplies,
} from "./thread-model";
import type { ThreadViewer } from "./thread-post";
import { useReplyView } from "./use-reply-view";

/** Whose replies the list shows: a post's, or a news story's or entry's. */
export type RepliesSource =
	| { id: string; kind: "post" }
	| { id: string; itemType: ReplyTargetType; kind: "item" };

/** The key of a thread in the viewer's live state. */
function sourceKey(source: RepliesSource): string {
	return source.kind === "post"
		? `post:${source.id}`
		: `${source.itemType}:${source.id}`;
}

/** The id the thread's whole reply count lives under. */
function countKey(source: RepliesSource): string {
	return source.kind === "post" ? source.id : sourceKey(source);
}

async function loadPage(
	source: RepliesSource,
	page: number,
	limit: number,
	{ show, sort }: ReplyView
): Promise<ThreadRepliesPage> {
	const query = `page=${page}&limit=${limit}&sort=${sort}&show=${show}`;
	if (source.kind === "post") {
		return await apiGet<ThreadRepliesPage>(
			`/api/community/posts/${source.id}/replies?${query}`
		);
	}
	const result = await apiGet<ItemRepliesResult>(
		`/api/community/items/${source.itemType}/${source.id}/replies?${query}`
	);
	return result.replies;
}

/** The filters a thread has for this viewer. */
function filtersOf(place: DockPlace, viewer: ThreadViewer | null) {
	const filters: ReplyFilter[] = ["all"];
	if (viewer) {
		filters.push("following");
	}
	if (place.kind === "post") {
		filters.push("author");
	}
	return filters;
}

/** Whether the list shows what the viewer sends to the post or item itself. */
function showsOwn(
	show: ReplyFilter,
	place: DockPlace,
	viewer: ThreadViewer | null
): boolean {
	if (show === "author") {
		return (
			place.kind === "post" &&
			Boolean(viewer?.handle) &&
			viewer?.handle === place.focused.handle
		);
	}
	return show === "all";
}

/** Whether a sent post answers the post or item itself, not one reply. */
function answersSource(source: RepliesSource, post: CommunityPost): boolean {
	return source.kind === "post"
		? post.replyToId === source.id
		: !post.replyToId;
}

/**
 * What the viewer sent in this tab, oldest first, and which of it answers the
 * source itself, for a list that shows these (`own`). A reply counts wherever
 * it was sent from: on the thread, on the page of the post it answers, or in
 * the feed.
 */
function sentFor(
	source: RepliesSource,
	all: ReadonlyMap<string, CommunityPost[]>,
	own: boolean
) {
	const sent = [...all.values()]
		.flat()
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
	const near =
		source.kind === "post" ? sent : (all.get(sourceKey(source)) ?? []);
	return {
		direct: near.filter((post) => own && answersSource(source, post)),
		sent,
	};
}

/** The first page of a list as it arrives, without what the viewer sent. */
function arrived(source: RepliesSource, page: ThreadRepliesPage, own: boolean) {
	return firstPageWithoutSent(page, {
		...sentFor(source, sentReplies.snapshot(), own),
		gone: gonePosts.snapshot(),
	});
}

/**
 * The replies of a post or an item, as Threads lists them: Top or Newest,
 * each with its group of answers one step in, under a heading with the
 * count, the filter and the sort, and the floating composer at the foot of the
 * screen. A reply button on any of them answers that one in the composer. Put
 * it last in its column, so the composer sticks.
 */
export function ThreadReplies({
	closed = false,
	count,
	headingAction,
	headingClassName,
	initial,
	onCount,
	place,
	returnTo,
	showEmptyHeading = false,
	source,
	viewer,
}: {
	/** The post of the page is gone: nobody can answer it here. */
	closed?: boolean;
	/** Every reply under the post or item, at any depth, for the heading. */
	count: number;
	initial: ThreadRepliesPage;
	/** A reply was sent or deleted here, so the posts above count it too. */
	onCount?: (change: 1 | -1) => void;
	/** Where the composer writes: the post of the page, or the item. */
	place: DockPlace;
	/** The page's address, without the sort and the filter. */
	returnTo: string;
	/** Shown in the heading, before the filter and the sort. */
	headingAction?: ReactNode;
	/** The heading's own spacing, when the page sets it. */
	headingClassName?: string;
	/** Show the heading before there is any reply. */
	showEmptyHeading?: boolean;
	source: RepliesSource;
	viewer: ThreadViewer | null;
}) {
	const firstView = {
		show: initial.show ?? "all",
		sort: initial.sort ?? "top",
	};
	const firstKey = replyViewHref("", firstView);
	const filters = filtersOf(place, viewer);
	const [asked, choose] = useReplyView(firstView);
	// A shared link can ask for a filter that is not there: that shows all.
	const show = filters.includes(asked.show) ? asked.show : "all";
	const { sort } = asked;
	const own = showsOwn(show, place, viewer);
	const key = replyViewHref("", { show, sort });
	// The pages read so far, by their view.
	const [pages, setPages] = useState<Record<string, ThreadRepliesPage>>(() => ({
		[firstKey]: arrived(
			source,
			initial,
			showsOwn(firstView.show, place, viewer)
		),
	}));
	const [loading, setLoading] = useState(false);
	const [failed, setFailed] = useState<string | null>(null);
	const { direct, sent } = sentFor(source, useAllLiveState(sentReplies), own);
	const sentIds = new Set(sent.map((post) => post.id));
	const liveCount = useLiveState(postReplyCounts, countKey(source));
	const sourceRef = useRef(source);
	sourceRef.current = source;
	const gone = useAllLiveState(gonePosts);
	const known = useRef(new Map<string, CommunityPost>()).current;
	const stored = pages[key];
	const base = stored ?? pages[firstKey] ?? initial;
	const page = withSentReplies(base, direct);
	const shownOf = (items: typeof page.items) =>
		items.filter((reply) => replyShown(reply, sent, gone));
	const rows = shownOf(page.items);
	const standing = page.total - page.items.length + rows.length;
	const left = repliesLeft(base);
	const viewFailed = failed === key && !stored;
	const changing = !(stored || viewFailed);
	const filtered = show !== "all";
	const shownCount = liveCount ?? count;

	useEffect(() => {
		if (stored || failed === key) {
			return;
		}
		let live = true;
		loadPage(sourceRef.current, 1, Math.max(1, initial.limit), { show, sort })
			.then((next) => {
				if (live) {
					const first = arrived(sourceRef.current, next, own);
					setPages((all) => ({ ...all, [key]: first }));
				}
			})
			.catch(() => {
				if (live) {
					setFailed(key);
				}
			});
		return () => {
			live = false;
		};
	}, [failed, initial.limit, key, own, show, sort, stored]);

	function counted(post: CommunityPost) {
		sentReplies.set(sourceKey(source), [
			...(sentReplies.get(sourceKey(source)) ?? []),
			post,
		]);
		moveCounts(post, 1);
		// What was just sent shows, also when the filter would leave it out.
		if (answersSource(source, post) && !own) {
			choose({ show: "all" });
		}
	}

	/** One reply more or less under everything it sits under. */
	function moveCounts(post: CommunityPost, change: 1 | -1) {
		const key = countKey(source);
		moveReplyCount(key, count, change);
		for (const above of postsAbove(post, known)) {
			if (above.id !== key) {
				moveReplyCount(above.id, above.replyCount, change);
			}
		}
		onCount?.(change);
	}

	function forget(post: CommunityPost, why: GoneWhy) {
		// The server counts a reported reply until a moderator hides it.
		if (why === "deleted") {
			moveCounts(post, -1);
		}
	}

	async function showMore() {
		setLoading(true);
		try {
			const limit = Math.max(1, base.limit);
			const hidden = base.items.filter(
				(reply) => !replyShown(reply, sent, gone)
			);
			const merged = await loadNextPage({
				base,
				dropped: hidden.length,
				load: async (at) =>
					groupsWithoutSent(
						await loadPage(source, at, limit, { show, sort }),
						sentFor(source, sentReplies.snapshot(), own).sent,
						gonePosts.snapshot()
					),
				sent: direct.filter((post) => !gone.has(post.id)),
			});
			setPages((all) => ({ ...all, [key]: merged }));
		} catch {
			toast.error("Could not load more replies.");
		} finally {
			setLoading(false);
		}
	}

	const listOf = (replies: typeof rows, old: boolean) => (
		<ol
			aria-busy={old}
			aria-label="Replies"
			className={cn("space-y-6 transition-opacity", old && "opacity-60")}
		>
			{replies.map((reply) => (
				<ReplyRow
					fresh={sentIds.has(reply.post.id)}
					gone={gone}
					inDock={!closed}
					key={reply.post.id}
					known={known}
					onGone={forget}
					reply={reply}
					sent={sent}
					viewer={viewer}
				/>
			))}
		</ol>
	);

	/** The replies in the other order, as a tap on it shows them at first. */
	const besideOf = (order: string) => {
		const other =
			pages[
				replyViewHref("", {
					show,
					sort: order === "newest" ? "newest" : "top",
				})
			];
		const shown = withSentReplies(other ?? pages[firstKey] ?? initial, direct);
		return listOf(shownOf(shown.items), !other);
	};

	const listAndBar = (
		<>
			<TabSlide name="replies" peek={besideOf} value={sort}>
				{viewFailed && (
					<RepliesFailed onRetry={() => setFailed(null)} show={show} />
				)}
				{filtered && stored && rows.length === 0 && left === 0 && (
					<NoReplies show={show} />
				)}
				{rows.length > 0 && !viewFailed && listOf(rows, changing)}
				{left > 0 && stored && (
					<button
						className={cn(MORE, "mt-6 ml-[52px]")}
						disabled={loading}
						onClick={showMore}
						type="button"
					>
						{loading ? "Loading..." : moreRepliesLabel(left)}
					</button>
				)}
			</TabSlide>
			{!closed && (
				<FloatingComposer
					onSent={counted}
					place={place}
					returnTo={returnTo}
					viewer={viewer}
				/>
			)}
		</>
	);

	return (
		// It has no box of its own: what sticks inside sticks to the page's.
		<div className="contents" data-swipe-tabs="">
			{(showEmptyHeading || filtered || rows.length > 0 || left > 0) && (
				<RepliesHeading
					action={headingAction}
					className={headingClassName}
					count={shownCount}
					filters={filters}
					onChoose={(next) => {
						setFailed(null);
						choose(next);
					}}
					path={returnTo}
					showControls={filtered || standing > 1}
					view={{ show, sort }}
				/>
			)}
			{/* Under an item the bar sticks below the heading only, so it never lies
			    on it. Under a post it sticks beside the post too. */}
			{source.kind === "item" ? <div>{listAndBar}</div> : listAndBar}
		</div>
	);
}
