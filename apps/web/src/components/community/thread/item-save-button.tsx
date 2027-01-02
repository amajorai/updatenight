"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { forgetKeptPagesAction } from "@/src/actions/kept-pages";
import { SaveMark } from "@/src/components/motion/save-mark";
import { useAccountFirst } from "@/src/hooks/use-account-first";
import { ApiError, problemText } from "@/src/lib/api-error";
import {
	itemSaveKey,
	requestItemSave,
	type SaveableType,
	sendItemSave,
} from "@/src/lib/item-saves";
import { itemSaves, useLiveState } from "@/src/lib/live-state";
import { withKeys } from "@/src/lib/shortcuts/list";
import { useViewer } from "@/src/lib/use-viewer";
import { ACTION_ICON, POST_ACTION } from "./post-actions";

/**
 * Save on a post, an article or a news story: the bookmark fills at once, and
 * the thing is in the Library. Tools have folders, so theirs is SavePopover.
 * A visitor signs up first, and it is saved after.
 */
export function ItemSaveButton({
	authenticated,
	id,
	noun,
	returnTo,
	type,
}: {
	authenticated: boolean;
	id: string;
	/** What is saved, for the button's name: "Save story". */
	noun: "article" | "post" | "reply" | "story";
	returnTo: string;
	type: SaveableType;
}) {
	const accountFirst = useAccountFirst();
	const key = itemSaveKey(type, id);
	const saved = useLiveState(itemSaves, key) ?? false;
	const [saves, setSaves] = useState(0);
	// A list may not know yet who reads it, so the lookup waits for the session.
	const { signedIn } = useViewer(false);

	useEffect(() => {
		if (signedIn) {
			requestItemSave(key);
		}
	}, [key, signedIn]);

	const signUpToSave = () =>
		accountFirst({ do: "save-item", id, type }, { returnTo });

	async function toggle() {
		if (!authenticated) {
			signUpToSave();
			return;
		}
		if (!saved) {
			setSaves((count) => count + 1);
		}
		try {
			await sendItemSave(key, !saved);
			// Back to the Library shows it as it is now.
			forgetKeptPagesAction().catch(() => undefined);
		} catch (error) {
			// The session ended, or was not known yet at the tap.
			if (error instanceof ApiError && error.status === 401) {
				signUpToSave();
				return;
			}
			toast.error(
				problemText(
					error,
					saved
						? "Could not remove it from Saved. Try again."
						: `Could not save this ${noun}. Try again.`
				)
			);
		}
	}

	return (
		<button
			aria-label={`Save ${noun}`}
			aria-pressed={saved}
			className={cn(
				buttonVariants({ size: "sm", variant: "ghost" }),
				POST_ACTION
			)}
			data-key-action="save"
			onClick={toggle}
			title={withKeys(saved ? "Saved" : "Save", "item.save")}
			type="button"
		>
			{/* The bookmark is Save and never red: red is for Like. */}
			<SaveMark className={ACTION_ICON} saved={saved} saves={saves} />
		</button>
	);
}
