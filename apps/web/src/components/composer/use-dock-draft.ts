"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
	browserDraftStorage,
	clearDraft,
	DRAFT_SAVE_DELAY_MS,
	type DraftReplyTo,
	pruneDrafts,
	readDraft,
	writeDraft,
} from "./drafts";
import { isPostType, type PostType } from "./post-panel";
import type { ComposeForm } from "./use-compose-form";

/**
 * The dock's draft of one place, kept in localStorage: its words, the reply
 * it answers, and for a new post its kind and project. It comes back when
 * the page loads, is saved 400ms after the last change and as the page goes
 * away, and is cleared by Cancel or a sent post.
 */
export function useDockDraft({
	form,
	replies,
	scope,
	signedIn,
}: {
	form: ComposeForm;
	/** The place writes replies, which have no kind or project. */
	replies: boolean;
	scope: string;
	signedIn: boolean;
}) {
	const [replyTo, setReplyTo] = useState<DraftReplyTo | null>(null);
	const [type, setType] = useState<PostType>("build-update");
	const [projectId, setProjectId] = useState("");
	const [hadPhotos, setHadPhotos] = useState(false);

	const restored = useRef(false);
	const { replaceText } = form;
	useEffect(() => {
		restored.current = false;
		const storage = browserDraftStorage();
		if (storage && signedIn) {
			const now = Date.now();
			pruneDrafts(storage, now);
			const saved = readDraft(storage, scope, now);
			if (saved) {
				replaceText(saved.markdown);
				setReplyTo(saved.replyTo);
				if (saved.kind && isPostType(saved.kind)) {
					setType(saved.kind);
				}
				setProjectId(saved.projectId ?? "");
				setHadPhotos(saved.hadPhotos === true);
			}
		}
		restored.current = true;
	}, [scope, signedIn, replaceText]);

	const photoCount = form.photos.photos.length;
	const markdown = form.draft.markdown;
	useEffect(() => {
		if (!signedIn) {
			return;
		}
		const save = () => {
			const storage = browserDraftStorage();
			if (storage && restored.current) {
				writeDraft(storage, scope, {
					hadPhotos: hadPhotos || photoCount > 0,
					kind: replies ? null : type,
					markdown,
					projectId: replies ? null : projectId || null,
					replyTo,
					savedAt: Date.now(),
				});
			}
		};
		const timer = window.setTimeout(save, DRAFT_SAVE_DELAY_MS);
		window.addEventListener("pagehide", save);
		return () => {
			window.clearTimeout(timer);
			window.removeEventListener("pagehide", save);
		};
	}, [
		scope,
		signedIn,
		hadPhotos,
		photoCount,
		replies,
		type,
		markdown,
		projectId,
		replyTo,
	]);

	/** Forget the draft: after Cancel or once it was sent. */
	const reset = useCallback(() => {
		setReplyTo(null);
		setProjectId("");
		setHadPhotos(false);
		const storage = browserDraftStorage();
		if (storage) {
			clearDraft(storage, scope);
		}
	}, [scope]);

	return {
		hadPhotos,
		projectId,
		replyTo,
		reset,
		setProjectId,
		setReplyTo,
		setType,
		type,
	};
}
