"use client";

import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTitle,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import Link from "next/link";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { ARTICLE_DRAFTS_PATH, NEW_ARTICLE_PATH } from "@/src/lib/articles";
import { DraftsList } from "./drafts-list";
import type { ComposeForm } from "./use-compose-form";
import type { DockDraft } from "./use-dock-draft";
import { useSavedDrafts } from "./use-saved-drafts";

const BUTTON =
	"inline-flex h-8 shrink-0 items-center rounded-lg px-2.5 text-[14px] text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 data-popup-open:text-foreground";

/**
 * Keeps the cursor in the box while a button beside the tabs is pressed. The
 * row of tools folds when the box loses the focus, which would move the button
 * away from under the pointer, and the press would be lost.
 */
function keepFocus(event: MouseEvent) {
	event.preventDefault();
}

/**
 * The drafts of a new post, at the right of the tabs: Save draft once
 * something is written, a way to a long article before that, and Drafts, the
 * list of what was saved. The list is a
 * popover over the dock, and a bottom drawer on phones.
 */
export function DraftBar({
	draft,
	form,
	onFocusBox,
	onFold,
	onHeldChange,
	signInHref,
}: {
	draft: DockDraft;
	form: ComposeForm;
	/** Puts the cursor in the box. */
	onFocusBox: () => void;
	/** Folds the dock, once its words are saved. */
	onFold: () => void;
	/** The list sits outside the dock, which must not fold while it is open. */
	onHeldChange: (held: boolean) => void;
	signInHref: string;
}) {
	const saved = useSavedDrafts({ draft, form, signInHref });
	const [open, setOpen] = useState(false);
	// A draft was opened, so the cursor goes to the box, not back to Drafts.
	const opened = useRef(false);

	function show(next: boolean) {
		if (next) {
			opened.current = false;
			saved.load();
		}
		onHeldChange(next);
		setOpen(next);
	}

	const release = useRef(onHeldChange);
	release.current = onHeldChange;
	useEffect(() => () => release.current(false), []);

	return (
		<>
			{!form.started && (
				<Link
					className={BUTTON}
					href={NEW_ARTICLE_PATH}
					onMouseDown={keepFocus}
				>
					Article
				</Link>
			)}
			{form.started && (
				<button
					className={BUTTON}
					disabled={form.saving}
					onClick={async () => {
						if (await saved.save()) {
							onFold();
						}
					}}
					onMouseDown={keepFocus}
					type="button"
				>
					Save<span className="max-[359px]:sr-only">&nbsp;draft</span>
				</button>
			)}
			<PopoverDrawer onOpenChange={show} open={open}>
				<PopoverDrawerTrigger className={BUTTON} onMouseDown={keepFocus}>
					Drafts
				</PopoverDrawerTrigger>
				<PopoverDrawerContent
					align="end"
					className="max-h-72 w-80 gap-0 overflow-y-auto rounded-xl p-0"
					// On phones the rows bring their own padding.
					drawerClassName="gap-0 px-2"
					finalFocus={() => !opened.current}
					side="top"
					sideOffset={6}
				>
					<PopoverDrawerTitle className="px-3 pt-3 pb-1 text-sm">
						Drafts
					</PopoverDrawerTitle>
					<DraftsList
						busy={form.saving}
						drafts={saved.drafts}
						onOpen={async (picked) => {
							if (await saved.open(picked)) {
								opened.current = true;
								show(false);
								onFocusBox();
							}
						}}
						onRemove={saved.remove}
						onRetry={saved.load}
						problem={saved.problem}
					/>
					<Link
						className="mt-1 block border-border border-t px-3 py-3 text-[13.5px] text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
						href={ARTICLE_DRAFTS_PATH}
						onClick={() => show(false)}
					>
						Your article drafts
					</Link>
				</PopoverDrawerContent>
			</PopoverDrawer>
		</>
	);
}
