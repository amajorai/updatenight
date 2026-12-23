"use client";

import type { SavedPostDraft } from "@updatenight/types";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { apiDelete, apiGet, apiPut } from "@/src/lib/api";
import { ApiError } from "@/src/lib/api-error";
import { discardUpload } from "../community/post-photos/use-post-photos";
import {
	DRAFTS_PATH,
	draftBody,
	draftPath,
	draftProblem,
	notReady,
	sameDraft,
	withDraft,
	withoutDraft,
} from "./saved-drafts";
import type { ComposeForm } from "./use-compose-form";
import type { DockDraft, DraftBox } from "./use-dock-draft";

const HTTP_UNAUTHORIZED = 401;

/**
 * The drafts of the account: save what is in the box, list them, open one or
 * delete one. Saving empties the box; a save that fails leaves everything
 * where it was. Opening one first saves what is in the box, so nothing is
 * ever written over.
 */
export function useSavedDrafts({
	draft,
	form,
	signInHref,
}: {
	draft: DockDraft;
	form: ComposeForm;
	signInHref: string;
}) {
	const router = useRouter();
	const [drafts, setDrafts] = useState<SavedPostDraft[] | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	// Counts the changes made here, so a list asked for before one of them
	// does not undo it.
	const changes = useRef(0);

	function change(next: (list: SavedPostDraft[]) => SavedPostDraft[]) {
		changes.current += 1;
		setDrafts((list) => list && next(list));
	}

	function tell(error: unknown, action: "delete" | "save") {
		if (error instanceof ApiError && error.status === HTTP_UNAUTHORIZED) {
			router.push(signInHref);
			return;
		}
		toast.error(draftProblem(error, action));
	}

	async function load() {
		const before = changes.current;
		setProblem(null);
		try {
			const answer = await apiGet<{ drafts: SavedPostDraft[] }>(DRAFTS_PATH);
			if (before === changes.current) {
				setDrafts(answer.drafts);
			} else {
				await load();
			}
		} catch (error) {
			setProblem(draftProblem(error, "load"));
		}
	}

	/** Saves the box, and says whether more was typed while it went out. */
	async function store(): Promise<"changed" | "failed" | "saved"> {
		const box = draft.current();
		const key = box.savedKey ?? crypto.randomUUID();
		// Before it goes out: trying again after a lost answer changes the same
		// draft instead of adding a second one.
		draft.attach(key);
		form.setSaving(true);
		try {
			const answer = await apiPut<{ draft: SavedPostDraft }>(
				draftPath(key),
				draftBody(box)
			);
			change((list) => withDraft(list, answer.draft));
			form.photos.markSaved(new Set(box.photos.map((photo) => photo.id)));
			return sameDraft(draft.current(), box) ? "saved" : "changed";
		} catch (error) {
			tell(error, "save");
			return "failed";
		} finally {
			form.setSaving(false);
		}
	}

	/** The box holds a saved draft, just as the list has it. */
	function isSaved(box: DraftBox): boolean {
		const listed = drafts?.find((other) => other.key === box.savedKey);
		return (
			listed !== undefined &&
			sameDraft(box, listed) &&
			box.photos.length === form.photos.photos.length
		);
	}

	function emptyBox() {
		form.clear(false);
		draft.reset();
	}

	/** Save draft. True when the box is saved and empty again. */
	async function save(): Promise<boolean> {
		const why = notReady(draft.current(), form.photos);
		if (why) {
			toast.error(why);
			return false;
		}
		const result = await store();
		if (result === "failed") {
			return false;
		}
		toast.success("Draft saved");
		if (result === "changed") {
			return false;
		}
		emptyBox();
		return true;
	}

	/** Puts a draft in the box. False when what was there could not be saved. */
	async function open(saved: SavedPostDraft): Promise<boolean> {
		const box = draft.current();
		const empty = box.markdown.trim() === "" && form.photos.photos.length === 0;
		if (!empty && box.savedKey === saved.key) {
			return true;
		}
		if (!(empty || isSaved(box))) {
			const why = notReady(box, form.photos);
			if (why) {
				toast.error(why);
				return false;
			}
			const result = await store();
			if (result === "failed") {
				return false;
			}
			if (result === "changed") {
				return open(saved);
			}
			toast.success("Your unfinished post is saved in Drafts");
		}
		draft.open(saved);
		return true;
	}

	async function putBack(saved: SavedPostDraft) {
		try {
			const answer = await apiPut<{ draft: SavedPostDraft }>(
				draftPath(saved.key),
				draftBody(saved)
			);
			change((list) => withDraft(list, answer.draft));
			toast.success("Draft restored");
		} catch (error) {
			toast.error(draftProblem(error, "save"), {
				action: { label: "Try again", onClick: () => putBack(saved) },
			});
		}
	}

	/** Deletes the uploads of a deleted draft, once Undo is gone. */
	function dropPhotos(saved: SavedPostDraft) {
		const inBox = new Set(draft.current().photos.map((photo) => photo.id));
		for (const { id } of saved.photos) {
			if (!inBox.has(id)) {
				discardUpload(id);
			}
		}
	}

	async function remove(saved: SavedPostDraft) {
		change((list) => withoutDraft(list, saved.key));
		try {
			await apiDelete(draftPath(saved.key));
		} catch (error) {
			change((list) => withDraft(list, saved));
			tell(error, "delete");
			return;
		}
		const box = draft.current();
		if (box.savedKey === saved.key) {
			if (sameDraft(box, saved)) {
				emptyBox();
			} else {
				// Changed since it was saved: the words stay, as a new post.
				draft.attach(null);
			}
		}
		let undone = false;
		const drop = () => {
			if (!undone) {
				dropPhotos(saved);
			}
		};
		toast.success("Draft deleted", {
			action: {
				label: "Undo",
				onClick: () => {
					undone = true;
					putBack(saved);
				},
			},
			onAutoClose: drop,
			onDismiss: drop,
		});
	}

	return { drafts, load, open, problem, remove, save };
}
