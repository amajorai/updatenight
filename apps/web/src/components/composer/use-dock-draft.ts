"use client";

import type { SavedPostDraft } from "@updatenight/types";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	type KeptPhoto,
	keptPhotosOf,
} from "../community/post-photos/photo-rules";
import type { ComposerViewer } from "./composer-model";
import {
	attemptFor,
	browserDraftStorage,
	clearDraft,
	DRAFT_SAVE_DELAY_MS,
	type DraftReplyTo,
	pruneDrafts,
	readDraft,
	type SendAttempt,
	type StoredDraft,
	writeDraft,
} from "./drafts";
import { isPostType, type PostType } from "./post-panel";
import type { ComposeForm, ComposeTarget } from "./use-compose-form";

/** What is in the box of a new post, as a saved draft keeps it. */
export interface DraftBox {
	allowReactions: boolean;
	markdown: string;
	photos: KeptPhoto[];
	projectId: string;
	/** The saved draft that is open in the box, if any. */
	savedKey: string | null;
	type: PostType;
}

type DraftContent = Omit<StoredDraft, "savedAt">;

/** Writes the draft of a place to this browser, or clears it when empty. */
function keep(scope: string, content: DraftContent) {
	const storage = browserDraftStorage();
	if (storage) {
		writeDraft(storage, scope, { ...content, savedAt: Date.now() });
	}
}

/** The draft this browser kept for the place, if it is this person's. */
function readKept(scope: string, owner: string | null): StoredDraft | null {
	const storage = browserDraftStorage();
	if (!storage) {
		return null;
	}
	const now = Date.now();
	pruneDrafts(storage, now, owner);
	return readDraft(storage, scope, now, owner);
}

/**
 * The dock's draft of one place, kept in localStorage: its words, its
 * uploaded photos, the reply it answers, and for a new post its kind, its
 * project, its reactions switch and the saved draft it came from. It comes back when the page
 * loads, is saved 400ms after the last change and as the page goes away, and
 * is cleared by Cancel, by Save draft and by a sent post.
 */
export function useDockDraft({
	form,
	replies,
	scope,
	viewer,
}: {
	form: ComposeForm;
	/** The place writes replies, which have no kind or project. */
	replies: boolean;
	scope: string;
	viewer: ComposerViewer | null;
}) {
	const [replyTo, setReplyTo] = useState<DraftReplyTo | null>(null);
	const [type, setType] = useState<PostType>("build-update");
	const [projectId, setProjectId] = useState("");
	const [allowReactions, setAllowReactions] = useState(false);
	const [savedKey, setSavedKey] = useState<string | null>(null);
	/** The last try to post what is in the box, until one succeeds. */
	const attempt = useRef<SendAttempt | null>(null);

	const owner = viewer?.id ?? null;
	const { replaceText } = form;
	const restorePhotos = form.photos.restore;
	const fill = useCallback(
		(draft: DraftContent | null) => {
			replaceText(draft?.markdown ?? "");
			restorePhotos(draft?.photos ?? [], draft?.hadPhotos === true);
			setReplyTo(draft?.replyTo ?? null);
			setType(
				draft?.kind && isPostType(draft.kind) ? draft.kind : "build-update"
			);
			setProjectId(draft?.projectId ?? "");
			setAllowReactions(draft?.allowReactions === true);
			setSavedKey(draft?.savedKey ?? null);
			attempt.current = draft?.attempt ?? null;
		},
		[replaceText, restorePhotos]
	);

	// Whose box of which place holds its draft again. Nothing is saved before
	// that: an empty box would take the place of the draft.
	const here = owner === null ? null : `${owner}:${scope}`;
	const [restored, setRestored] = useState<string | null>(null);
	const ready = here !== null && restored === here;
	const held = useRef<string | null>(null);
	/** Saves what is not saved yet; null when all of it is. */
	const flush = useRef<(() => void) | null>(null);
	useEffect(() => {
		if (here === null) {
			return;
		}
		const draft = readKept(scope, owner);
		// A box that moves to another place leaves the words of the last one.
		if (draft || (held.current !== null && held.current !== here)) {
			fill(draft);
		}
		held.current = here;
		setRestored(here);
		return () => flush.current?.();
	}, [here, owner, scope, fill]);

	const photos = form.photos.photos;
	const markdown = form.draft.markdown;
	const content = (): DraftContent => {
		const { kept: uploaded, lost } = keptPhotosOf(photos);
		return {
			allowReactions: allowReactions && !replies,
			attempt: attempt.current,
			hadPhotos: lost,
			kind: replies ? null : type,
			markdown,
			owner,
			photos: uploaded,
			projectId: replies ? null : projectId || null,
			replyTo,
			savedKey: replies ? null : savedKey,
		};
	};
	const latest = useRef(content);
	latest.current = content;

	// biome-ignore lint/correctness/useExhaustiveDependencies: `content` is made of the values listed here
	useEffect(() => {
		if (!ready) {
			return;
		}
		const save = () => {
			flush.current = null;
			keep(scope, content());
		};
		flush.current = save;
		const timer = window.setTimeout(save, DRAFT_SAVE_DELAY_MS);
		return () => window.clearTimeout(timer);
	}, [
		ready,
		scope,
		owner,
		photos,
		replies,
		type,
		markdown,
		projectId,
		allowReactions,
		replyTo,
		savedKey,
	]);

	useEffect(() => {
		const leave = () => flush.current?.();
		window.addEventListener("pagehide", leave);
		return () => window.removeEventListener("pagehide", leave);
	}, []);

	/** Forget the draft: after Cancel, or once it was saved or sent. */
	const reset = useCallback(() => {
		flush.current = null;
		attempt.current = null;
		setReplyTo(null);
		setProjectId("");
		setAllowReactions(false);
		setSavedKey(null);
		const storage = browserDraftStorage();
		if (storage) {
			clearDraft(storage, scope);
		}
	}, [scope]);

	/**
	 * The key to send `sent` with. Kept at once, before it goes out: the same
	 * post has the same key again when its answer is lost, also after a reload.
	 */
	function sendingKey(sent: string): string {
		const next = attemptFor(attempt.current, sent, () => crypto.randomUUID());
		attempt.current = next;
		keep(scope, latest.current());
		return next.key;
	}

	/**
	 * The post or reply of this place went out. What is `left` in the box is a
	 * new one, which no saved draft holds yet. A box that writes for another
	 * place by now keeps all it has; only the sent draft is forgotten.
	 */
	function posted(left: boolean) {
		if (held.current !== here) {
			const storage = browserDraftStorage();
			if (storage) {
				clearDraft(storage, scope);
			}
			return;
		}
		if (!left) {
			reset();
			return;
		}
		attempt.current = null;
		setSavedKey(null);
	}

	/**
	 * Ties the box to a saved draft of the account, or to none. Kept at once,
	 * so saving again after a reload never makes a second draft.
	 */
	function attach(key: string | null) {
		setSavedKey(key);
		keep(scope, { ...latest.current(), savedKey: key });
	}

	/** Puts a saved draft in the box, in place of what is there. */
	function open(saved: SavedPostDraft) {
		fill({
			allowReactions: saved.allowReactions,
			kind: saved.type,
			markdown: saved.markdown,
			photos: saved.photos.map((photo) => ({ ...photo, saved: true })),
			projectId: saved.projectId,
			replyTo: null,
			savedKey: saved.key,
		});
	}

	/** What is in the box right now, also after a wait. */
	function current(): DraftBox {
		const now = latest.current();
		return {
			allowReactions: now.allowReactions === true,
			markdown: now.markdown,
			photos: now.photos ?? [],
			projectId: now.projectId ?? "",
			savedKey: now.savedKey ?? null,
			type: now.kind && isPostType(now.kind) ? now.kind : "build-update",
		};
	}

	const target: ComposeTarget = {
		allowReactions,
		draftKey: savedKey,
		kind: "post",
		projectId,
		type,
	};
	return {
		allowReactions,
		attach,
		current,
		open,
		posted,
		projectId,
		ready,
		replyTo,
		reset,
		savedKey,
		sendingKey,
		setAllowReactions,
		setProjectId,
		setReplyTo,
		setType,
		target,
		type,
	};
}

export type DockDraft = ReturnType<typeof useDockDraft>;
