"use client";

import type { CommunityPost } from "@updatenight/types";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { useAccountFirst } from "@/src/hooks/use-account-first";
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
import type { ReplyTo } from "../community/thread/thread-model";
import { restAfterSend } from "./composer-model";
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
			allowReactions: boolean;
			/** The saved draft the post was written from, which goes with it. */
			draftKey: string | null;
			kind: "post";
			projectId: string;
			type: CommunityPost["type"];
	  };

/** The answer of the feed API to a new post or reply. */
interface SentAnswer {
	crossPostFailed?: boolean;
	crossPosts?: number;
	draftKept?: boolean;
	id: string;
	post?: CommunityPost;
}

/** A post or reply that went out. */
export interface SentPost {
	/** More was written or added meanwhile, which is still in the box. */
	left: boolean;
	/** The post as saved. */
	post: CommunityPost | null;
}

/** A draft's words as the editor would report them. */
export function draftOf(markdown: string): PostDraft {
	return markdown
		? { markdown, text: toPlainText(fromPostMarkdown(markdown)) }
		: EMPTY_DRAFT;
}

/** What the post or reply says, in the words of the feed API. */
function payloadOf(
	target: ComposeTarget,
	draft: PostDraft,
	photos: readonly PendingPhoto[]
) {
	if (target.kind === "post") {
		return buildPostPayload({
			allowReactions: target.allowReactions,
			draft,
			photos,
			projectId: target.projectId,
			type: target.type,
		});
	}
	const attachments = attachmentsOf(photos);
	return {
		body: draft.markdown,
		tags: hashtagsOf(draft.text),
		...target.to,
		...(attachments.length > 0 && { attachments }),
	};
}

/** What goes along with a new post: its saved draft and where else it goes. */
function extrasOf(target: ComposeTarget) {
	return target.kind === "post"
		? {
				...(target.draftKey && { draftKey: target.draftKey }),
				crossPostTo: crossPostTo(),
			}
		: {};
}

function postedText(reply: boolean, crossPosts = 0): string {
	if (crossPosts > 0) {
		return "Posted here, and on its way to your linked accounts";
	}
	return reply ? "Reply posted" : "Posted";
}

/** Says that a post or reply went out, and what did not go with it. */
function showSent(answer: SentAnswer, reply: boolean) {
	if (answer.crossPostFailed) {
		toast.warning(
			"Posted here, but not to all of your linked accounts. Check them in your account settings."
		);
	}
	if (answer.draftKept) {
		toast.warning("Posted, but its draft is still in Drafts. Delete it there.");
	} else if (!answer.crossPostFailed) {
		toast.success(postedText(reply, answer.crossPosts));
	}
}

/** Says why a post or reply did not go, or sends the user where to fix it. */
function showSendError(
	error: unknown,
	reply: boolean,
	router: ReturnType<typeof useRouter>,
	accountFirst: ReturnType<typeof useAccountFirst>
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
		accountFirst({ do: "write" }, { page: "login" });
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
	const accountFirst = useAccountFirst();
	const router = useRouter();
	const [draft, setDraft] = useState(EMPTY_DRAFT);
	const [saving, setSaving] = useState(false);
	// A new key gives a new editor, holding the draft, after a change from
	// outside the editor: a cancel, a sent post, words carried from Search.
	const [editorKey, setEditorKey] = useState(0);
	const photos = usePostPhotos();
	// What is in the box now, for a send that waited for its answer.
	const latest = useRef({ draft, photos: photos.photos });
	latest.current = { draft, photos: photos.photos };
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

	/**
	 * Takes what was sent out of the box. True when something is left: words
	 * typed or photos added since then, which nobody has seen yet.
	 */
	function clearSent(markdown: string, sent: readonly PendingPhoto[]): boolean {
		const now = latest.current;
		const rest = restAfterSend(markdown, now.draft.markdown);
		if (rest === "" || rest !== now.draft.markdown) {
			replaceText(rest);
		}
		const keys = new Set(sent.map((photo) => photo.key));
		photos.dropSent(keys);
		return (
			rest.trim() !== "" || now.photos.some((photo) => !keys.has(photo.key))
		);
	}

	/**
	 * Sends the draft; null when it did not go. `keyFor` gives the key of this
	 * sending: the same one again for the same content, so that trying again
	 * after a lost answer never posts twice.
	 */
	async function send(
		target: ComposeTarget,
		keyFor: (content: string) => string
	): Promise<SentPost | null> {
		if (!canSend) {
			return null;
		}
		const reply = target.kind === "reply";
		setSaving(true);
		try {
			const payload = payloadOf(target, draft, photos.photos);
			const answer = await apiPost<SentAnswer>("/api/community/feed", {
				...payload,
				...extrasOf(target),
				postKey: keyFor(JSON.stringify(payload)),
			});
			const left = clearSent(draft.markdown, photos.photos);
			showSent(answer, reply);
			return { left, post: answer.post ?? null };
		} catch (error) {
			showSendError(error, reply, router, accountFirst);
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
