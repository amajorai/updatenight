"use client";

import type { CommunityComment, CommunityPost } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { ArrowUpRight, Heart, MessageCircle, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { apiPost } from "@/src/lib/api";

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

	return (
		<article className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
			<div className="flex items-start justify-between gap-3">
				<div className="flex min-w-0 items-center gap-3">
					<Link
						aria-label={`View ${initialPost.author.name}'s profile`}
						className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground/7 font-semibold text-foreground/65 text-sm"
						href={`/people/${initialPost.author.handle}`}
					>
						{initialPost.author.name.slice(0, 1).toUpperCase()}
					</Link>
					<div className="min-w-0">
						<Link
							className="block truncate font-semibold text-sm hover:underline"
							href={`/people/${initialPost.author.handle}`}
						>
							{initialPost.author.name}
						</Link>
						<p className="truncate text-foreground/40 text-xs">
							@{initialPost.author.handle} · {shortDate(initialPost.createdAt)}
						</p>
					</div>
				</div>
				<span className="shrink-0 rounded-full bg-foreground/5 px-2.5 py-1 text-[10px] text-foreground/55">
					{typeLabel}
				</span>
			</div>

			<p className="mt-4 whitespace-pre-wrap text-[14px] text-foreground/85 leading-relaxed">
				{initialPost.body}
			</p>

			{initialPost.projectId && (
				<Link
					className="mt-3 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
					href={`/projects/${initialPost.projectId}`}
				>
					View the project <ArrowUpRight className="size-3.5" />
				</Link>
			)}

			{initialPost.tags.length > 0 && (
				<div className="mt-3 flex flex-wrap gap-1.5">
					{initialPost.tags.map((tag) => (
						<span
							className="rounded-full bg-foreground/5 px-2.5 py-1 text-[10px] text-foreground/55"
							key={tag}
						>
							#{tag}
						</span>
					))}
				</div>
			)}

			<div className="mt-4 flex items-center gap-1 border-border/60 border-t pt-3">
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
					onClick={() => setReplyOpen((current) => !current)}
					size="sm"
					variant="ghost"
				>
					<MessageCircle className="size-4" />
					{commentCount}
					<span className="sr-only">replies</span>
				</Button>
				<div className="ml-auto text-[10px] text-foreground/35">
					Build in public
				</div>
			</div>

			{replyOpen && (
				<div className="mt-3 border-border/60 border-t pt-3">
					{comments.length > 0 && (
						<div className="space-y-3 pb-3">
							{comments.map((comment) => (
								<div className="flex gap-2.5" key={comment.id}>
									<span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground/7 font-semibold text-[10px] text-foreground/60">
										{comment.author.name.slice(0, 1).toUpperCase()}
									</span>
									<div className="min-w-0 flex-1 rounded-xl bg-foreground/[0.035] px-3 py-2">
										<p className="font-semibold text-xs">
											{comment.author.name}
										</p>
										<p className="mt-1 whitespace-pre-wrap text-foreground/70 text-xs leading-relaxed">
											{comment.body}
										</p>
									</div>
								</div>
							))}
						</div>
					)}
					<form className="flex items-center gap-2" onSubmit={submitReply}>
						<label className="sr-only" htmlFor={`reply-${initialPost.id}`}>
							Write a reply
						</label>
						<input
							className="h-10 min-w-0 flex-1 rounded-full border border-border bg-background px-4 text-sm outline-none placeholder:text-foreground/35 focus-visible:ring-2 focus-visible:ring-ring"
							id={`reply-${initialPost.id}`}
							maxLength={800}
							onChange={(event) => setReply(event.target.value)}
							placeholder="Add something useful..."
							value={reply}
						/>
						<Button
							aria-label="Post reply"
							disabled={!reply.trim() || saving}
							size="icon"
							type="submit"
						>
							<Send className="size-4" />
						</Button>
					</form>
					{!authenticated && (
						<p className="mt-2 text-foreground/45 text-xs">
							<Link className="underline underline-offset-2" href="/login">
								Sign in
							</Link>{" "}
							to reply.
						</p>
					)}
				</div>
			)}
		</article>
	);
}
