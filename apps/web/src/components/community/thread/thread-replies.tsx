"use client";

import type {
	CommunityPost,
	ItemRepliesResult,
	ReplyAnswersPage,
	ReplySort,
	ReplyTargetType,
	ThreadRepliesPage,
	ThreadReply,
} from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiGet } from "@/src/lib/api";
import {
	postReplyCounts,
	sentReplies,
	useLiveState,
} from "@/src/lib/live-state";
import type { DockPlace } from "../../composer/composer-model";
import { FloatingComposer } from "../../composer/floating-composer";
import { RepliesHeading } from "./replies-heading";
import {
	ANSWERS_STEP,
	postsAbove,
	replyingToOf,
	shownGroup,
} from "./thread-groups";
import {
	moreRepliesLabel,
	nextPageNumber,
	repliesLeft,
	withNextPage,
	withSentReplies,
} from "./thread-model";
import { ThreadPost, type ThreadViewer } from "./thread-post";
import { useReplySort } from "./use-reply-sort";

/** Whose replies the list shows: a post's, or a news story's or entry's. */
export type RepliesSource =
	| { id: string; kind: "post" }
	| { id: string; itemType: ReplyTargetType; kind: "item" };

const MORE =
	"inline-flex items-center rounded-full font-semibold text-[14px] text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11";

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
 * A direct reply with its group one step in: every answer under it at any
 * depth, oldest first, the first two shown and the rest opened in place.
 * The thread line runs beside the group and ends with it.
 */
function ReplyRow({
	fresh: sentHere,
	known,
	reply,
	sent,
	viewer,
}: {
	/** The viewer just sent this reply: it fades in. */
	fresh: boolean;
	/** Every post the list shows, by id, for counting a new answer. */
	known: Map<string, CommunityPost>;
	reply: ThreadReply;
	sent: CommunityPost[];
	viewer: ThreadViewer | null;
}) {
	const [gone, setGone] = useState(false);
	const [hidden, setHidden] = useState<string[]>([]);
	const [extra, setExtra] = useState<CommunityPost[]>([]);
	const [open, setOpen] = useState(false);
	const [total, setTotal] = useState(reply.preview.length + reply.moreReplies);
	const [loading, setLoading] = useState(false);
	const group = shownGroup({ extra, open, reply, sent, total });
	const answers = group.answers.filter((post) => !hidden.includes(post.id));
	const fresh = new Set(sent.map((post) => post.id));
	known.set(reply.post.id, reply.post);
	for (const answer of [...reply.preview, ...extra, ...group.answers]) {
		known.set(answer.id, answer);
	}
	if (gone) {
		return null;
	}

	async function viewMore() {
		if (!open && extra.length > 0) {
			setOpen(true);
			return;
		}
		setLoading(true);
		try {
			const offset = reply.preview.length + extra.length;
			const next = await apiGet<ReplyAnswersPage>(
				`/api/community/posts/${reply.post.id}/answers?offset=${offset}&limit=${ANSWERS_STEP}`
			);
			setExtra((list) => {
				const have = new Set(
					[...reply.preview, ...list].map((post) => post.id)
				);
				return [...list, ...next.items.filter((post) => !have.has(post.id))];
			});
			setTotal(next.total);
			setOpen(true);
		} catch {
			toast.error("Could not load more replies.");
		} finally {
			setLoading(false);
		}
	}

	const answered = answers.length > 0 || group.left > 0;
	return (
		<li className={cn(sentHere && "un-reply-in")}>
			<ThreadPost
				line={answered}
				onGone={() => setGone(true)}
				post={reply.post}
				replyInDock
				variant="reply"
				viewer={viewer}
			>
				{answers.length > 0 && (
					<ol className="mt-4 space-y-4">
						{answers.map((answer) => (
							<li
								className={cn(fresh.has(answer.id) && "un-reply-in")}
								key={answer.id}
							>
								<ThreadPost
									onGone={() => setHidden((ids) => [...ids, answer.id])}
									post={answer}
									replyInDock
									replyingTo={replyingToOf(answer, reply.post.id, answers)}
									variant="nested"
									viewer={viewer}
								/>
							</li>
						))}
					</ol>
				)}
				{(group.left > 0 || group.canHide) && (
					<button
						aria-expanded={group.left === 0}
						className={cn(MORE, answers.length > 0 ? "mt-2" : "mt-3")}
						disabled={loading}
						onClick={group.left > 0 ? viewMore : () => setOpen(false)}
						type="button"
					>
						{group.left > 0 &&
							(loading ? "Loading..." : moreRepliesLabel(group.left))}
						{group.left === 0 && "Hide replies"}
					</button>
				)}
			</ThreadPost>
		</li>
	);
}

/**
 * The replies of a post or an item, as Threads lists them: Top or Newest,
 * each with its group of answers one step in, under a heading with the
 * count and the sort, and the floating composer at the foot of the screen.
 * A reply button on any of them answers that one in the composer. Put it
 * last in its column, so the composer sticks.
 */
export function ThreadReplies({
	count,
	headingAction,
	headingClassName,
	initial,
	onSent,
	place,
	returnTo,
	showEmptyHeading = false,
	source,
	viewer,
}: {
	/** Every reply under the post or item, at any depth, for the heading. */
	count: number;
	initial: ThreadRepliesPage;
	/** A reply was sent from here. */
	onSent?: (post: CommunityPost) => void;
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
	const sent = useLiveState(sentReplies, sourceKey(source)) ?? [];
	const sentIds = new Set(sent.map((post) => post.id));
	const liveCount = useLiveState(postReplyCounts, countKey(source));
	const sourceRef = useRef(source);
	sourceRef.current = source;
	const known = useRef(new Map<string, CommunityPost>()).current;
	const stored = pages[sort];
	const base = stored ?? pages[firstSort] ?? initial;
	const page = withSentReplies(
		base,
		sent.filter((post) => answersSource(source, post))
	);
	const left = repliesLeft(base);
	const shownCount = liveCount ?? count;

	useEffect(() => {
		if (stored) {
			return;
		}
		let live = true;
		setLoading(true);
		loadPage(sourceRef.current, 1, Math.max(1, initial.limit), sort)
			.then((next) => {
				if (live) {
					setPages((all) => ({ ...all, [sort]: next }));
				}
			})
			.catch(() => {
				if (live) {
					toast.error("Could not sort the replies.");
				}
			})
			.finally(() => {
				if (live) {
					setLoading(false);
				}
			});
		return () => {
			live = false;
		};
	}, [initial.limit, sort, stored]);

	function counted(post: CommunityPost) {
		sentReplies.set(sourceKey(source), [
			...(sentReplies.get(sourceKey(source)) ?? []),
			post,
		]);
		const key = countKey(source);
		postReplyCounts.set(key, (postReplyCounts.get(key) ?? count) + 1);
		for (const above of postsAbove(post, known)) {
			if (above.id !== key) {
				postReplyCounts.set(
					above.id,
					(postReplyCounts.get(above.id) ?? above.replyCount) + 1
				);
			}
		}
		onSent?.(post);
	}

	async function showMore() {
		setLoading(true);
		try {
			const next = await loadPage(
				source,
				nextPageNumber(base),
				Math.max(1, base.limit),
				sort
			);
			setPages((all) => ({ ...all, [sort]: withNextPage(base, next) }));
		} catch {
			toast.error("Could not load more replies.");
		} finally {
			setLoading(false);
		}
	}

	const listAndBar = (
		<>
			{page.items.length > 0 && (
				<ol
					aria-busy={loading && !stored}
					aria-label="Replies"
					className={cn(
						"space-y-6 transition-opacity",
						loading && !stored && "opacity-60"
					)}
				>
					{page.items.map((reply) => (
						<ReplyRow
							fresh={sentIds.has(reply.post.id)}
							key={reply.post.id}
							known={known}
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
			<FloatingComposer
				onSent={counted}
				place={place}
				returnTo={returnTo}
				viewer={viewer}
			/>
		</>
	);

	return (
		<>
			{(showEmptyHeading || page.items.length > 0) && (
				<RepliesHeading
					action={headingAction}
					className={headingClassName}
					count={shownCount}
					onChoose={choose}
					path={returnTo}
					showSort={page.total > 1}
					sort={sort}
				/>
			)}
			{/* Under an item the bar sticks below the heading only, so it never lies
			    on it. Under a post it sticks beside the post too. */}
			{source.kind === "item" ? <div>{listAndBar}</div> : listAndBar}
		</>
	);
}
