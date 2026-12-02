"use client";

import type { CommunityComment, CommunityPost } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { ArrowUpRight, Heart, MessageCircle, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
	AVATAR,
	FIELD,
	PANEL,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { apiPost } from "@/src/lib/api";
import { hashtagsOf } from "@/src/lib/post-markdown";
import { PostBody } from "./post-body";

const postTypeLabels: Record<CommunityPost["type"], string> = {
	launch: "Just launched",
	"build-update": "Build update",
	discussion: "Open discussion",
};

function shortDate(value: string): string {
	return new Date(value).toLocaleDateString("en-SG", {
		day: "numeric",
		month: "short",
	});
}

export function FeedPostCard({
	authenticated,
	initialPost,
}: {
	authenticated: boolean;
	initialPost: CommunityPost;
}) {
	const router = useRouter();
	const [liked, setLiked] = useState(initialPost.liked);
	const [likeCount, setLikeCount] = useState(initialPost.likeCount);
	const [commentCount, setCommentCount] = useState(initialPost.commentCount);
	const [comments, setComments] = useState<CommunityComment[]>(
		initialPost.comments
	);
	const [replyOpen, setReplyOpen] = useState(false);
	const [reply, setReply] = useState("");
	const [saving, setSaving] = useState(false);

	async function toggleLike() {
		if (!authenticated) {
			router.push(`/login?redirect=${encodeURIComponent("/")}`);
			return;
		}

		try {
			const result = await apiPost<{ liked: boolean; likeCount: number }>(
				`/api/community/feed/${initialPost.id}/like`
			);
			setLiked(result.liked);
			setLikeCount(result.likeCount);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Could not react.");
		}
	}

	async function submitReply(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const body = reply.trim();
		if (!body || saving) {
			return;
		}
		if (!authenticated) {
			router.push(`/login?redirect=${encodeURIComponent("/")}`);
			return;
		}

		setSaving(true);
		try {
			const result = await apiPost<{
				comment: CommunityComment;
				commentCount: number;
			}>(`/api/community/feed/${initialPost.id}/comments`, { body });
			setComments((current) => [...current, result.comment].slice(-5));
			setCommentCount(result.commentCount);
			setReply("");
			toast.success("Reply posted");
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not post reply."
			);
		} finally {
			setSaving(false);
		}
	}

	const typeLabel = postTypeLabels[initialPost.type];
	// A hashtag written in the post already shows there, so only the tags
	// that are not in the words get a pill of their own.
	const written = new Set(hashtagsOf(initialPost.body));
	const extraTags = initialPost.tags.filter((tag) => !written.has(tag));

	function openReplies() {
		// A visitor can read replies; with none to read, the button leads to
		// signing in instead of opening an empty thread.
		if (!authenticated && comments.length === 0) {
			router.push(`/login?redirect=${encodeURIComponent("/")}`);
			return;
		}
		setReplyOpen((current) => !current);
	}

	return (
		<article className={PANEL}>
			<div className="flex items-start justify-between gap-3">
				<div className="flex min-w-0 items-center gap-3">
					<Link
						aria-label={`View ${initialPost.author.name}'s profile`}
						className={`${AVATAR} size-10 bg-background text-sm`}
						href={`/people/${initialPost.author.handle}`}
					>
						{initialPost.author.name.slice(0, 1).toUpperCase()}
					</Link>
					<div className="min-w-0">
						<Link
							className="block truncate font-medium text-[14.5px] hover:underline"
							href={`/people/${initialPost.author.handle}`}
						>
							{initialPost.author.name}
						</Link>
						<p className="truncate text-[12.5px] text-foreground/45">
							@{initialPost.author.handle} · {shortDate(initialPost.createdAt)}
						</p>
					</div>
				</div>
				<span className={`${TAG} shrink-0 bg-background`}>{typeLabel}</span>
			</div>

			<PostBody body={initialPost.body} className="mt-4 text-foreground/80" />

			{initialPost.projectId && (
				<Link
					className="mt-3 inline-flex items-center gap-1 font-medium text-[13.5px] hover:underline"
					href={`/projects/${initialPost.projectId}`}
				>
					View the project <ArrowUpRight className="size-3.5" />
				</Link>
			)}

			{extraTags.length > 0 && (
				<div className="mt-3 flex flex-wrap gap-1.5">
					{extraTags.map((tag) => (
						<span className={`${TAG} bg-background`} key={tag}>
							#{tag}
						</span>
					))}
				</div>
			)}

			<div className="mt-4 flex items-center gap-1 border-border border-t pt-3">
				<Button
					aria-pressed={liked}
					className={
						liked ? "text-rose-600 hover:text-rose-600" : "text-foreground/50"
					}
					onClick={toggleLike}
					size="sm"
					variant="ghost"
				>
					<Heart className={liked ? "size-4 fill-current" : "size-4"} />
					{likeCount}
					<span className="sr-only">likes</span>
				</Button>
				<Button
					aria-expanded={replyOpen}
					className="text-foreground/50"
					onClick={openReplies}
					size="sm"
					variant="ghost"
				>
					<MessageCircle className="size-4" />
					{commentCount}
					<span className="sr-only">replies</span>
				</Button>
				<div className="ml-auto text-[12px] text-foreground/40">
					Build in public
				</div>
			</div>

			{replyOpen && (
				<div className="mt-3 border-border border-t pt-3">
					{comments.length > 0 && (
						<div className="space-y-3 pb-3">
							{comments.map((comment) => (
								<div className="flex gap-2.5" key={comment.id}>
									<span
										className={`${AVATAR} size-7 bg-background text-[11px]`}
									>
										{comment.author.name.slice(0, 1).toUpperCase()}
									</span>
									<div className="min-w-0 flex-1 rounded-xl bg-background px-3.5 py-2.5">
										<p className="font-medium text-[13px]">
											{comment.author.name}
										</p>
										<p className="mt-1 whitespace-pre-wrap text-[13px] text-foreground/70 leading-relaxed">
											{comment.body}
										</p>
									</div>
								</div>
							))}
						</div>
					)}
					{authenticated && (
						<form className="flex items-center gap-2" onSubmit={submitReply}>
							<label className="sr-only" htmlFor={`reply-${initialPost.id}`}>
								Write a reply
							</label>
							<input
								className={`${FIELD} h-10 min-w-0 flex-1 rounded-full px-4`}
								id={`reply-${initialPost.id}`}
								maxLength={800}
								onChange={(event) => setReply(event.target.value)}
								placeholder="Add something useful..."
								value={reply}
							/>
							<Button
								aria-label="Post reply"
								className="rounded-full"
								disabled={!reply.trim() || saving}
								size="icon"
								type="submit"
							>
								<Send className="size-4" />
							</Button>
						</form>
					)}
				</div>
			)}
		</article>
	);
}
