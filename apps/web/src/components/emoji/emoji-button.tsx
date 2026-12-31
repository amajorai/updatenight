"use client";

import { PopoverDrawerTrigger } from "@updatenight/ui/components/popover-drawer";
import { Smile } from "lucide-react";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { toolButtonClass } from "@/src/components/community/composer-tool";
import { EmojiPicker } from "./emoji-picker";

/** Whether the focus is still where the picker was, or nowhere. */
function focusIsLoose(): boolean {
	const { activeElement } = document;
	const picker = document
		.querySelector("[data-emoji-panel]")
		?.closest("[role=dialog]");
	return (
		activeElement === null ||
		activeElement === document.body ||
		Boolean(picker?.contains(activeElement))
	);
}

/**
 * The button beside a text that opens the emoji picker. A picked emoji goes
 * where the cursor is, and after it the cursor is back in the text.
 */
export function EmojiButton({
	className = toolButtonClass(),
	iconClassName = "size-4",
	onBack,
	onHeldChange,
	onInsert,
	side = "top",
}: {
	className?: string;
	iconClassName?: string;
	/** Puts the cursor back in the text, once the picker is gone. */
	onBack: () => void;
	/** The picker sits outside the box, which must not fold while it is open. */
	onHeldChange?: (held: boolean) => void;
	onInsert: (emoji: string) => void;
	side?: ComponentProps<typeof EmojiPicker>["side"];
}) {
	const [open, setOpen] = useState(false);
	const release = useRef(onHeldChange);
	release.current = onHeldChange;
	useEffect(() => () => release.current?.(false), []);

	return (
		<EmojiPicker
			finalFocus={false}
			onOpenChange={(next) => {
				setOpen(next);
				if (next) {
					onHeldChange?.(true);
				}
			}}
			onOpenChangeComplete={(next) => {
				if (next) {
					return;
				}
				if (focusIsLoose()) {
					onBack();
				}
				onHeldChange?.(false);
			}}
			onPick={onInsert}
			open={open}
			side={side}
		>
			<PopoverDrawerTrigger
				aria-label="Add emoji"
				className={className}
				// The cursor stays in the text while the button is pressed.
				onMouseDown={(event) => event.preventDefault()}
				title="Add emoji"
				type="button"
			>
				<Smile aria-hidden="true" className={iconClassName} />
			</PopoverDrawerTrigger>
		</EmojiPicker>
	);
}
