"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Maximize2, Minimize2, X } from "lucide-react";
import type { KeyboardEvent, MouseEvent } from "react";
import { isShortcut, shortcutAria, withKeys } from "@/src/lib/shortcuts/list";
import { useIsMac } from "@/src/lib/shortcuts/use-shortcuts";

const BUTTON =
	"inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** Keeps the cursor in the words while a button beside them is pressed. */
function keepFocus(event: MouseEvent) {
	event.preventDefault();
}

/** Ctrl or Cmd with Shift and E moves the composer, in both directions. */
export function isSizeKey(event: KeyboardEvent): boolean {
	return isShortcut(event, "composer.size");
}

/**
 * The buttons at the top right of the open composer: one that moves it to the
 * dialog, or from there back to the bottom of the page, and in the dialog a
 * way to close it. Phones close their drawer by pulling it down.
 */
export function SizeButtons({
	expanded,
	onClose,
	onToggle,
}: {
	expanded: boolean;
	onClose: () => void;
	onToggle: () => void;
}) {
	const label = expanded ? "Move back to the bottom" : "Write in a larger box";
	const mac = useIsMac();
	const Icon = expanded ? Minimize2 : Maximize2;
	return (
		<>
			<button
				aria-keyshortcuts={shortcutAria("composer.size")}
				aria-label={label}
				className={BUTTON}
				onClick={onToggle}
				onMouseDown={keepFocus}
				title={withKeys(label, "composer.size", mac)}
				type="button"
			>
				<Icon aria-hidden="true" className="size-4" />
			</button>
			{expanded && (
				<button
					aria-label="Close"
					className={cn(BUTTON, "max-sm:hidden")}
					onClick={onClose}
					onMouseDown={keepFocus}
					title="Close. Your words are kept."
					type="button"
				>
					<X aria-hidden="true" className="size-[18px]" />
				</button>
			)}
		</>
	);
}
