"use client";

import type { CommunityAuthor, CommunityComment } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { Heart, Reply } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import { LikeHeart } from "@/src/components/motion/like-heart";
import { TimeAgo } from "@/src/components/time-ago";
import { apiPost } from "@/src/lib/api";
import { mentionParts, type ThreadReply } from "./reply-thread-model";
import { useReplyGestures } from "./use-reply-gestures";

/** The small label after the name of a reply by the post's author: solid in light, a soft tint in dark. */
export const AUTHOR_BADGE =
	"inline-flex h-[18px] shrink-0 items-center rounded-full bg-foreground px-1.5 font-semibold text-[10.5px] text-background leading-none tracking-[0.01em] dark:bg-foreground/12 dark:text-foreground/80";

/** A small text button under a reply, with a finger-sized hit area. */
const REPLY_ACTION =
	"relative rounded-full font-semibold text-[12.5px] text-foreground/50 outline-none transition-colors after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** An action in the row a long press opens. */
const PRESS_ACTION =
	"inline-flex h-11 items-center rounded-full bg-muted px-4 font-medium text-[13.5px] text-foreground outline-none transition-colors active:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The post author's photo with a small heart on its corner, as on Threads and
 * Instagram, under a reply the author liked.
 */
export function AuthorLikedMark({ author }: { author: CommunityAuthor }) {
	return (
		<span
			aria-label={`Liked by ${author.name}, the author`}
			className="relative inline-flex size-[18px] shrink-0"
			role="img"
			title={`Liked by ${author.name}`}
		>
			<UserAvatar className="size-[18px]" name={author.name} />
			<span
				aria-hidden="true"
				className="absolute -right-1 -bottom-1 flex size-3 items-center justify-center rounded-full bg-frame"
			>
				<Heart className="size-2 fill-rose-500 text-rose-500" />
			</span>
		</span>
	);
}

/** The words of a reply, with the people of the thread linked. */
function ReplyBody({
	body,
	known,
}: {
	body: string;
	known: ReadonlySet<string>;
}) {
	return (
		<p className="whitespace-pre-wrap break-words text-[14px] text-foreground/75 leading-relaxed">
			{mentionParts(body, known).map((part, index) =>
				part.kind === "mention" ? (
					<HoverPreview
						className="font-medium text-foreground hover:underline"
						href={`/people/${part.handle}`}
						// biome-ignore lint/suspicious/noArrayIndexKey: the parts never reorder
						key={index}
						target={{ handle: part.handle, type: "person" }}
					>
						{part.text}
					</HoverPreview>
				) : (
					part.text
				)
			)}
		</p>
	);
}

/** The reply arrow that shows as a finger slides a reply right. */
function SwipeHint({ armed, offset }: { armed: boolean; offset: number }) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"absolute top-1/2 left-1 flex size-8 -translate-y-1/2 items-center justify-center rounded-full transition-[opacity,background-color,color]",
				armed ? "bg-foreground text-background" : "bg-frame text-foreground/60"
			)}
			style={{ opacity: Math.min(1, offset / 40) }}
		>
			<Reply className="size-4" />
		</span>
	);
}

/** The writer's photo; a reply still being sent has no page to link to yet. */
function ReplyAvatar({ reply }: { reply: ThreadReply }) {
	if (reply.pending) {
		return <UserAvatar className="size-7 shrink-0" name={reply.author.name} />;
	}
	return (
		<HoverPreview
			aria-label={`View ${reply.author.name}'s profile`}
			className="size-7 shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
			href={`/people/${reply.author.handle}`}
			target={{ handle: reply.author.handle, type: "person" }}
		>
			<UserAvatar className="size-7" name={reply.author.name} />
		</HoverPreview>
	);
}

/** The writer's name, the Author badge and the time, or "Sending…". */
function ReplyHead({ reply }: { reply: ThreadReply }) {
	const time = "shrink-0 text-[12.5px] text-foreground/45";
	// On a narrow screen the time moves to its own line, so the name and the
	// badge stay whole.
	return (
		<p className="flex min-w-0 flex-wrap items-center gap-x-2 text-[13.5px] leading-5">
			<span className="flex min-w-0 max-w-full items-center gap-1.5">
				{reply.pending ? (
					<span className="truncate font-semibold text-foreground">
						{reply.author.name}
					</span>
				) : (
					<HoverPreview
						className="truncate font-semibold text-foreground hover:underline"
						href={`/people/${reply.author.handle}`}
						target={{ handle: reply.author.handle, type: "person" }}
					>
						{reply.author.name}
					</HoverPreview>
				)}
				{reply.byAuthor && <span className={AUTHOR_BADGE}>Author</span>}
			</span>
			{reply.pending ? (
				<span className={time}>Sending…</span>
			) : (
				<TimeAgo className={time} value={reply.createdAt} />
			)}
		</p>
	);
}

/** The actions a long press on a reply opens, each a finger tall. */
function PressActions({
	copied,
	liked,
	onCopy,
	onLike,
	onReply,
}: {
	copied: boolean;
	liked: boolean;
	onCopy: () => void;
	onLike: () => void;
	onReply?: () => void;
}) {
	return (
		<div className="mt-2 mb-1 ml-9.5 flex flex-wrap gap-2">
			{onReply && (
				<button className={PRESS_ACTION} onClick={onReply} type="button">
					Reply
				</button>
			)}
			<button className={PRESS_ACTION} onClick={onLike} type="button">
				{liked ? "Unlike" : "Like"}
			</button>
			<button className={PRESS_ACTION} onClick={onCopy} type="button">
				{copied ? "Copied" : "Copy text"}
			</button>
		</div>
	);
}

export function FeedReply({
	authenticated,
	initialReply,
	known = new Set(),
	onError = (message) => toast.error(message),
	onReply,
	postAuthor,
	threadBase,
}: {
	authenticated: boolean;
	initialReply: ThreadReply;
	/** The handles of the people in the thread; only these link. */
	known?: ReadonlySet<string>;
	/** Where a failure is told; a toast unless the thread shows it itself. */
	onError?: (message: string) => void;
	/** Answers this reply. Without it the reply cannot be answered. */
	onReply?: (reply: CommunityComment) => void;
	postAuthor: CommunityAuthor;
	/** Where the thread lives on the API, e.g. /api/community/feed/<post>. */
	threadBase: string;
}) {
	const router = useRouter();
	const reply = initialReply;
	const [liked, setLiked] = useState(Boolean(reply.liked));
	const [likeCount, setLikeCount] = useState(reply.likeCount ?? 0);
	const [authorLiked, setAuthorLiked] = useState(Boolean(reply.authorLiked));
	const [actions, setActions] = useState(false);
	const [copied, setCopied] = useState(false);
	const row = useRef<HTMLLIElement>(null);
	const answer = onReply && !reply.pending ? () => onReply(reply) : undefined;
	const gestures = useReplyGestures({
		enabled: !reply.pending,
		onLongPress: () => setActions(true),
		onSwipe: () => answer?.(),
	});

	// The actions close on a tap anywhere else.
	useEffect(() => {
		if (!actions) {
			return;
		}
		const close = (event: PointerEvent) => {
			if (!row.current?.contains(event.target as Node)) {
				setActions(false);
			}
		};
		document.addEventListener("pointerdown", close);
		return () => document.removeEventListener("pointerdown", close);
	}, [actions]);

	async function toggleLike() {
		if (!authenticated) {
			router.push(`/login?redirect=${encodeURIComponent("/")}`);
			return;
		}

		// The heart answers the tap at once; the server's answer settles it.
		const before = { authorLiked, liked, likeCount };
		setLiked(!liked);
		setLikeCount(likeCount + (liked ? -1 : 1));
		try {
			const result = await apiPost<{
				authorLiked: boolean;
				liked: boolean;
				likeCount: number;
			}>(`${threadBase}/comments/${reply.id}/like`);
			setLiked(result.liked);
			setLikeCount(result.likeCount);
			setAuthorLiked(result.authorLiked);
		} catch (error) {
			setLiked(before.liked);
			setLikeCount(before.likeCount);
			setAuthorLiked(before.authorLiked);
			onError(error instanceof Error ? error.message : "Could not react.");
		}
	}

	async function copyText() {
		try {
			await navigator.clipboard.writeText(reply.body);
			setCopied(true);
			setTimeout(() => {
				setCopied(false);
				setActions(false);
			}, 1200);
		} catch {
			onError("Could not copy the reply.");
		}
	}

	return (
		<li
			className={cn(
				"relative -mx-2 pointer-coarse:select-none rounded-2xl px-2 py-1 transition-colors [-webkit-touch-callout:none]",
				actions && "bg-foreground/[0.05]",
				reply.pending && "opacity-60"
			)}
			ref={row}
		>
			{answer && <SwipeHint armed={gestures.armed} offset={gestures.offset} />}
			<div
				className="flex touch-pan-y gap-2.5"
				style={{
					transform: gestures.offset
						? `translateX(${gestures.offset}px)`
						: undefined,
					transition: gestures.offset ? "none" : "transform 200ms ease-out",
				}}
				{...gestures.handlers}
			>
				<ReplyAvatar reply={reply} />
				<div className="min-w-0 flex-1">
					<ReplyHead reply={reply} />
					<ReplyBody body={reply.body} known={known} />
					{(answer || authorLiked) && (
						<p className="mt-1.5 flex items-center gap-3">
							{answer && (
								<button className={REPLY_ACTION} onClick={answer} type="button">
									Reply
								</button>
							)}
							{authorLiked && <AuthorLikedMark author={postAuthor} />}
						</p>
					)}
				</div>
				<button
					aria-label={liked ? "Unlike reply" : "Like reply"}
					aria-pressed={liked}
					className={cn(
						"pointer-coarse:-my-2 -mt-0.5 -mr-1 flex pointer-coarse:w-11 w-8 shrink-0 flex-col items-center gap-0.5 self-start rounded-full pointer-coarse:py-2.5 py-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
						liked
							? "text-rose-600"
							: "text-foreground/40 hover:text-foreground/70"
					)}
					disabled={reply.pending}
					onClick={toggleLike}
					type="button"
				>
					<LikeHeart className="size-3.5" liked={liked} />
					<span className="min-h-3.5 text-[11.5px] tabular-nums leading-none">
						{likeCount > 0 ? likeCount : ""}
					</span>
				</button>
			</div>
			{actions && (
				<PressActions
					copied={copied}
					liked={liked}
					onCopy={copyText}
					onLike={() => {
						setActions(false);
						toggleLike();
					}}
					onReply={
						answer &&
						(() => {
							setActions(false);
							answer();
						})
					}
				/>
			)}
		</li>
	);
}
