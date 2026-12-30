"use client";

import type {
	CommunityPost,
	ItemRepliesResult,
	ReplySort,
	ReplyTargetType,
	ThreadRepliesPage,
} from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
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
import { MORE, ReplyRow } from "./reply-row";
import { postsAbove, replyShown } from "./thread-groups";
import {
	loadNextPage,
	moreRepliesLabel,
	repliesLeft,
	withSentReplies,
} from "./thread-model";
import type { ThreadViewer } from "./thread-post";
import { useReplySort } from "./use-reply-sort";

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
	sort: ReplySort
): Promise<ThreadRepliesPage> {
	const query = `page=${page}&limit=${limit}&sort=${sort}`;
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

/** Whether a sent post answers the post or item itself, not one reply. */
function answersSource(source: RepliesSource, post: CommunityPost): boolean {
	return source.kind === "post"
		? post.replyToId === source.id
		: !post.replyToId;
}

/**
 * The replies of a post or an item, as Threads lists them: Top or Newest,
 * each with its group of answers one step in, under a heading with the
 * count and the sort, and the floating composer at the foot of the screen.
 * A reply button on any of them answers that one in the composer. Put it
 * last in its column, so the composer sticks.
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
	/** The page's address, without the sort. */
	returnTo: string;
	/** Shown in the heading, before the sort. */
	headingAction?: ReactNode;
	/** The heading's own spacing, when the page sets it. */
	headingClassName?: string;
	/** Show the heading before there is any reply. */
	showEmptyHeading?: boolean;
	source: RepliesSource;
	viewer: ThreadViewer | null;
}) {
	const firstSort = initial.sort ?? "top";
	const [sort, choose] = useReplySort(firstSort);
	const [pages, setPages] = useState<
		Partial<Record<ReplySort, ThreadRepliesPage>>
	>({ [firstSort]: initial });
	const [loading, setLoading] = useState(false);
	const [failed, setFailed] = useState<ReplySort | null>(null);
	const sent = useLiveState(sentReplies, sourceKey(source)) ?? [];
	const sentIds = new Set(sent.map((post) => post.id));
	const liveCount = useLiveState(postReplyCounts, countKey(source));
	const sourceRef = useRef(source);
	sourceRef.current = source;
	const gone = useAllLiveState(gonePosts);
	const known = useRef(new Map<string, CommunityPost>()).current;
	const stored = pages[sort];
	const base = stored ?? pages[firstSort] ?? initial;
	const sentHere = sent.filter((post) => answersSource(source, post));
	const page = withSentReplies(base, sentHere);
	const rows = page.items.filter((reply) => replyShown(reply, sent, gone));
	const standing = page.total - page.items.length + rows.length;
	const left = repliesLeft(base);
	const sortFailed = failed === sort && !stored;
	const sorting = !(stored || sortFailed);
	const shownCount = liveCount ?? count;

	useEffect(() => {
		if (stored || failed === sort) {
			return;
		}
		let live = true;
		loadPage(sourceRef.current, 1, Math.max(1, initial.limit), sort)
			.then((next) => {
				if (live) {
					setPages((all) => ({ ...all, [sort]: next }));
				}
			})
			.catch(() => {
				if (live) {
					setFailed(sort);
				}
			});
		return () => {
			live = false;
		};
	}, [failed, initial.limit, sort, stored]);

	function counted(post: CommunityPost) {
		sentReplies.set(sourceKey(source), [
			...(sentReplies.get(sourceKey(source)) ?? []),
			post,
		]);
		moveCounts(post, 1);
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
				load: (at) => loadPage(source, at, limit, sort),
				sent: sentHere.filter((post) => !gone.has(post.id)),
			});
			setPages((all) => ({ ...all, [sort]: merged }));
		} catch {
			toast.error("Could not load more replies.");
		} finally {
			setLoading(false);
		}
	}

	const listAndBar = (
		<>
			{sortFailed && (
				<div role="alert">
					<p className="text-[14px] text-foreground/60">
						Could not sort the replies.
					</p>
					<button
						className={cn(MORE, "mt-2")}
						onClick={() => setFailed(null)}
						type="button"
					>
						Try again
					</button>
				</div>
			)}
			{rows.length > 0 && !sortFailed && (
				<ol
					aria-busy={sorting}
					aria-label="Replies"
					className={cn(
						"space-y-6 transition-opacity",
						sorting && "opacity-60"
					)}
				>
					{rows.map((reply) => (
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
			)}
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
		<>
			{(showEmptyHeading || rows.length > 0 || left > 0) && (
				<RepliesHeading
					action={headingAction}
					className={headingClassName}
					count={shownCount}
					onChoose={(next) => {
						setFailed(null);
						choose(next);
					}}
					path={returnTo}
					showSort={standing > 1}
					sort={sort}
				/>
			)}
			{/* Under an item the bar sticks below the heading only, so it never lies
			    on it. Under a post it sticks beside the post too. */}
			{source.kind === "item" ? <div>{listAndBar}</div> : listAndBar}
		</>
	);
}
