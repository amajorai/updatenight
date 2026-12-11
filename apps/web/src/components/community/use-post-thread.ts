"use client";

import type { CommunityComment, CommunityPost } from "@updatenight/types";
import { useCallback, useRef, useState } from "react";
import { apiGet, apiPost } from "@/src/lib/api";
import { useViewer } from "@/src/lib/use-viewer";
import {
	type ThreadReply,
	threadOf,
	withMention,
	withoutMention,
} from "./reply-thread-model";

type LoadState = "done" | "error" | "idle" | "loading";

function messageOf(error: unknown, fallback: string): string {
	return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * The replies of one post and the box that answers it, shared by the bottom
 * sheet on a phone and the panel under the post on a wide screen.
 *
 * The feed brings the last five replies; opening the thread loads the rest.
 * A reply shows the moment it is sent and is taken back if sending fails.
 */
export function usePostThread({
	authenticated,
	base,
	fresh = false,
	post,
}: {
	authenticated: boolean;
	/**
	 * Where the thread lives on the API; a post's by default. A news story or
	 * a catalog entry in the feed keeps its own under /api/community/items.
	 */
	base?: string;
	/** Load the whole thread when it opens, whatever the counts say. */
	fresh?: boolean;
	post: Pick<CommunityPost, "commentCount" | "comments" | "id">;
}) {
	const path = base ?? `/api/community/feed/${post.id}`;
	const { viewer } = useViewer(authenticated);
	const [replies, setReplies] = useState<ThreadReply[]>(post.comments);
	const [count, setCount] = useState(post.commentCount);
	// With every reply already in the feed, there is nothing more to load.
	const [load, setLoad] = useState<LoadState>(
		!fresh && post.commentCount <= post.comments.length ? "done" : "idle"
	);
	const [draft, setDraft] = useState("");
	const [replyTo, setReplyTo] = useState<CommunityComment | null>(null);
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	/** The threads the viewer opened, or answered into. */
	const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
	const pendingCount = useRef(0);

	const fetchAll = useCallback(async () => {
		if (load === "loading" || load === "done") {
			return;
		}
		setLoad("loading");
		try {
			const result = await apiGet<{
				commentCount: number;
				items: CommunityComment[];
			}>(`${path}/comments`);
			// A reply still being sent stays at the end.
			setReplies((current) => [
				...result.items,
				...current.filter((reply) => reply.pending),
			]);
			setCount(result.commentCount);
			setLoad("done");
		} catch {
			setLoad("error");
		}
	}, [load, path]);

	const openThread = useCallback((id: string, shown = true) => {
		setOpen((current) => {
			const next = new Set(current);
			if (shown) {
				next.add(id);
			} else {
				next.delete(id);
			}
			return next;
		});
	}, []);

	const startReply = useCallback((reply: CommunityComment) => {
		setReplyTo(reply);
		setDraft((current) => withMention(current, reply.author.handle));
		setError(null);
	}, []);

	const cancelReply = useCallback(() => {
		if (replyTo) {
			const { handle } = replyTo.author;
			setDraft((text) => withoutMention(text, handle));
		}
		setReplyTo(null);
	}, [replyTo]);

	async function send(): Promise<void> {
		const body = draft.trim();
		if (!(body && authenticated) || sending) {
			return;
		}
		const answering = replyTo;
		pendingCount.current += 1;
		const pending: ThreadReply = {
			author: { handle: "", name: viewer?.name || "You" },
			body,
			createdAt: new Date().toISOString(),
			id: `pending-${pendingCount.current}`,
			parentId: answering ? threadOf(answering) : undefined,
			pending: true,
		};
		setReplies((current) => [...current, pending]);
		setCount((current) => current + 1);
		if (pending.parentId) {
			openThread(pending.parentId);
		}
		setDraft("");
		setReplyTo(null);
		setError(null);
		setSending(true);
		try {
			const result = await apiPost<{
				comment: CommunityComment;
				commentCount: number;
			}>(`${path}/comments`, {
				body,
				...(answering ? { parentId: answering.id } : {}),
			});
			setReplies((current) =>
				current.map((reply) =>
					reply.id === pending.id ? result.comment : reply
				)
			);
			setCount(result.commentCount);
		} catch (failure) {
			// Taken back, with the words back in the box to send again.
			setReplies((current) =>
				current.filter((reply) => reply.id !== pending.id)
			);
			setCount((current) => current - 1);
			setDraft((current) => current || body);
			setReplyTo((current) => current ?? answering);
			setError(messageOf(failure, "Could not post reply."));
		} finally {
			setSending(false);
		}
	}

	return {
		base: path,
		cancelReply,
		count,
		draft,
		error,
		fetchAll,
		load,
		open,
		openThread,
		replies,
		replyTo,
		send,
		sending,
		setDraft,
		setError,
		startReply,
	};
}

export type PostThread = ReturnType<typeof usePostThread>;
