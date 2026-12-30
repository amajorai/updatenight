"use client";

import type { CommunityPost } from "@updatenight/types";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { apiPost } from "@/src/lib/api";
import { ApiError, problemText } from "@/src/lib/api-error";
import {
	fromPostMarkdown,
	hashtagsOf,
	toPlainText,
} from "@/src/lib/post-markdown";
import type { PostDraft } from "../community/post-editor";
import { buildPostPayload } from "../community/post-payload";
import {
	attachmentsOf,
	type PendingPhoto,
} from "../community/post-photos/photo-rules";
import { usePostPhotos } from "../community/post-photos/use-post-photos";
import { loginHref, type ReplyTo } from "../community/thread/thread-model";
import { crossPostTo } from "./cross-post-choice";

export const POST_MAX_LENGTH = 2000;
/** The count only shows once the limit is in sight. */
export const COUNT_FROM = POST_MAX_LENGTH * 0.8;
const EMPTY_DRAFT: PostDraft = { markdown: "", text: "" };
const HTTP_UNAUTHORIZED = 401;
const HTTP_NO_PROFILE = 409;

/** What the dock sends: a reply to `to`, or a new post of a kind. */
export type ComposeTarget =
	| { kind: "reply"; to: ReplyTo }
	| {
			/** The saved draft the post was written from, which goes with it. */
			draftKey: string | null;
			kind: "post";
			projectId: string;
			type: CommunityPost["type"];
	  };

/** A draft's words as the editor would report them. */
export function draftOf(markdown: string): PostDraft {
	return markdown
		? { markdown, text: toPlainText(fromPostMarkdown(markdown)) }
		: EMPTY_DRAFT;
}

/** The body the feed API takes for the target, with its photos. */
function payloadOf(
	target: ComposeTarget,
	draft: PostDraft,
	photos: readonly PendingPhoto[]
) {
	if (target.kind === "post") {
		return {
			...buildPostPayload({
				draft,
				photos,
				projectId: target.projectId,
				type: target.type,
			}),
			...(target.draftKey && { draftKey: target.draftKey }),
			crossPostTo: crossPostTo(),
		};
	}
	const attachments = attachmentsOf(photos);
	return {
		body: draft.markdown,
		tags: hashtagsOf(draft.text),
		...target.to,
		...(attachments.length > 0 && { attachments }),
	};
}

function postedText(reply: boolean, crossPosts = 0): string {
	if (crossPosts > 0) {
		return "Posted here, and on its way to your linked accounts";
	}
	return reply ? "Reply posted" : "Posted";
}

/** Says why a post or reply did not go, or sends the user where to fix it. */
function showSendError(
	error: unknown,
	reply: boolean,
	router: ReturnType<typeof useRouter>
) {
	if (error instanceof ApiError && error.status === HTTP_NO_PROFILE) {
		toast.error(
			reply
				? "Set up your public profile before replying."
				: "Set up your public profile before posting."
		);
		router.push("/portfolio");
		return;
	}
	if (error instanceof ApiError && error.status === HTTP_UNAUTHORIZED) {
		router.push(loginHref(window.location.pathname));
		return;
	}
	toast.error(
		problemText(
			error,
			`Could not send the ${reply ? "reply" : "post"}. Check your connection and try again.`
		)
	);
}

/**
 * The words, photos and sending of the dock, for a post or a reply. The
 * same rules as before the dock: 2000 characters, photos that have to finish
 * uploading, a public profile to post, and signing in on a lapsed session.
 */
export function useComposeForm() {
	const router = useRouter();
	const [draft, setDraft] = useState(EMPTY_DRAFT);
	const [saving, setSaving] = useState(false);
	// A new key gives a new editor, holding the draft, after a change from
	// outside the editor: a cancel, a sent post, words carried from Search.
	const [editorKey, setEditorKey] = useState(0);
	const photos = usePostPhotos();
	const length = draft.markdown.length;
	const tooLong = length > POST_MAX_LENGTH;
	const started = length > 0 || photos.photos.length > 0;
	const canSend =
		draft.markdown.trim().length > 0 &&
		!tooLong &&
		!saving &&
		!photos.busy &&
		!photos.failed;

	/** Puts new words in the editor. */
	const replaceText = useCallback((markdown: string) => {
		setDraft(draftOf(markdown));
		setEditorKey((key) => key + 1);
	}, []);

	function clear(keepPhotos: boolean) {
		replaceText("");
		photos.reset(keepPhotos);
	}

	/** Sends the draft; null when it did not go, else the post as saved. */
	async function send(
		target: ComposeTarget
	): Promise<{ post: CommunityPost | null } | null> {
		if (!canSend) {
			return null;
		}
		const reply = target.kind === "reply";
		setSaving(true);
		try {
			const payload = payloadOf(target, draft, photos.photos);
			const result = await apiPost<{
				crossPostFailed?: boolean;
				crossPosts?: number;
				draftKept?: boolean;
				id: string;
				post?: CommunityPost;
			}>("/api/community/feed", payload);
			clear(false);
			if (result.crossPostFailed) {
				toast.warning(
					"Posted here, but not to all of your linked accounts. Check them in your account settings."
				);
			}
			if (result.draftKept) {
				toast.warning(
					"Posted, but its draft is still in Drafts. Delete it there."
				);
			} else if (!result.crossPostFailed) {
				toast.success(postedText(reply, result.crossPosts));
			}
			return { post: result.post ?? null };
		} catch (error) {
			showSendError(error, reply, router);
			return null;
		} finally {
			setSaving(false);
		}
	}

	return {
		canSend,
		clear,
		draft,
		editorKey,
		length,
		photos,
		replaceText,
		saving,
		send,
		setDraft,
		setSaving,
		started,
		tooLong,
	};
}

export type ComposeForm = ReturnType<typeof useComposeForm>;
