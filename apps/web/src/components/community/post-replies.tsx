"use client";

import type { CommunityAuthor, CommunityComment } from "@updatenight/types";
import { useRef, useSyncExternalStore } from "react";
import { BottomSheet } from "./bottom-sheet";
import { FloatingReply } from "./floating-reply";
import { ReplyForm } from "./reply-form";
import { ReplyThread, ThreadLoadError } from "./reply-thread";
import type { PostThread } from "./use-post-thread";

/** Below lg, where the tab bar shows, replies open in the bottom sheet. */
const SHEET_QUERY = "(max-width: 1023.98px)";

/** Whether replies open in the bottom sheet on this screen. */
export function useRepliesInSheet(): boolean {
	return useSyncExternalStore(
		(onChange) => {
			const list = window.matchMedia(SHEET_QUERY);
			list.addEventListener("change", onChange);
			return () => list.removeEventListener("change", onChange);
		},
		() => window.matchMedia(SHEET_QUERY).matches,
		() => false
	);
}

interface RepliesProps {
	authenticated: boolean;
	/** What the sheet is called for a screen reader; the post's by default. */
	label?: string;
	loginHref: string;
	postAuthor: CommunityAuthor;
	postId: string;
	thread: PostThread;
}

/**
 * The box's field and the two ways into it: answering a reply fills in the
 * handle and puts the cursor after it, inside the same tap, so a phone's
 * keyboard comes up.
 */
function useComposer(thread: PostThread) {
	const field = useRef<HTMLTextAreaElement>(null);

	function answer(reply: CommunityComment) {
		thread.startReply(reply);
		const textarea = field.current;
		if (!textarea) {
			return;
		}
		textarea.focus({ preventScroll: true });
		requestAnimationFrame(() => {
			const end = textarea.value.length;
			textarea.setSelectionRange(end, end);
		});
	}

	function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		thread.send();
	}

	return { answer, field, submit };
}

/** "Replies", then the count in a quieter tone, as the titan.tf sheet does. */
function RepliesTitle({ count }: { count: number }) {
	return (
		<>
			Replies
			{count > 0 ? (
				<span className="ml-1.5 font-medium text-foreground/45 tabular-nums">
					{count}
				</span>
			) : null}
		</>
	);
}

/** The replies of a post in a sheet over the feed, on a phone. */
export function PostRepliesSheet({
	onClose,
	...props
}: RepliesProps & { onClose: () => void }) {
	const { authenticated, label, loginHref, postAuthor, postId, thread } = props;
	const composer = useComposer(thread);
	const empty = thread.load === "done" && thread.replies.length === 0;

	return (
		<BottomSheet
			footer={
				<ReplyForm
					authenticated={authenticated}
					error={thread.error}
					fieldRef={composer.field}
					id={`sheet-reply-${postId}`}
					loginHref={loginHref}
					onCancelReplyTo={thread.cancelReply}
					onChange={thread.setDraft}
					onSubmit={composer.submit}
					replyTo={thread.replyTo?.author}
					saving={thread.sending}
					value={thread.draft}
					variant="sheet"
				/>
			}
			label={label ?? `Replies to ${postAuthor.name}'s post`}
			onClose={onClose}
			title={<RepliesTitle count={thread.count} />}
		>
			{empty ? (
				<div className="py-10 text-center">
					<p className="font-semibold text-[15px]">No replies yet</p>
					<p className="mt-1 text-[14px] text-foreground/55">
						Start the conversation.
					</p>
				</div>
			) : (
				<ReplyThread
					authenticated={authenticated}
					onError={thread.setError}
					onReply={authenticated ? composer.answer : undefined}
					postAuthor={postAuthor}
					thread={thread}
				/>
			)}
			<ThreadLoadError thread={thread} />
		</BottomSheet>
	);
}

/** The replies of a post under it, on a wide screen. */
export function PostRepliesPanel(props: RepliesProps) {
	const { authenticated, loginHref, postAuthor, postId, thread } = props;
	const composer = useComposer(thread);

	return (
		<div className="mt-2 rounded-2xl bg-frame p-3.5">
			{thread.replies.length > 0 || thread.load === "loading" ? (
				<ReplyThread
					authenticated={authenticated}
					onReply={authenticated ? composer.answer : undefined}
					postAuthor={postAuthor}
					thread={thread}
				/>
			) : null}
			<ThreadLoadError thread={thread} />
			<FloatingReply
				authenticated={authenticated}
				error={thread.error}
				fieldRef={composer.field}
				id={`reply-${postId}`}
				loginHref={loginHref}
				onCancelReplyTo={thread.cancelReply}
				onChange={thread.setDraft}
				onSubmit={composer.submit}
				replyTo={thread.replyTo?.author}
				saving={thread.sending}
				value={thread.draft}
			/>
		</div>
	);
}
