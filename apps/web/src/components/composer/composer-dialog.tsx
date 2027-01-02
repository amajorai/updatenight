"use client";

import { Credenza, CredenzaContent } from "@updatenight/ui/components/credenza";
import { useKeyboardInset } from "@updatenight/ui/hooks/use-keyboard-inset";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import type { CSSProperties, RefObject } from "react";
import { ComposerSlot } from "./composer-slot";

/** The composer gives and takes the focus itself. */
const leaveFocus = () => false;

/** Keeps the dialog in the middle of what a tablet's keyboard leaves free. */
function aboveKeyboard(
	keyboard: CSSProperties | undefined
): CSSProperties | undefined {
	if (!keyboard) {
		return;
	}
	const free = `(100dvh - ${keyboard.top}px - ${keyboard.bottom}px)`;
	return {
		height: `min(720px, calc(${free} - 2rem))`,
		top: `calc(${keyboard.top}px + ${free} / 2)`,
	};
}

/**
 * The large place to write: a dialog in the middle of the screen, and a
 * drawer of full height on phones. It only holds the composer, which lives in
 * the dock's own tree and is moved in here (see composer-slot.tsx).
 */
export function ComposerDialog({
	host,
	label,
	mayClose,
	onClose,
	onPlaced,
	onReopen,
	open,
	picture,
}: {
	host: HTMLElement;
	label: string;
	/** False while Escape is for a list of choices on top of the dialog. */
	mayClose: () => boolean;
	onClose: () => void;
	onPlaced: () => void;
	/** Forward in the browser, after Back closed the drawer. */
	onReopen: () => void;
	open: boolean;
	picture: RefObject<HTMLElement | null>;
}) {
	const phone = useIsPhone();
	const keyboard = useKeyboardInset();

	const change = (next: boolean) => {
		if (next) {
			onReopen();
		} else if (mayClose()) {
			onClose();
		}
	};
	return (
		<Credenza onOpenChange={change} open={open} startFull>
			<CredenzaContent
				aria-label={label}
				bare
				className={
					phone
						? undefined
						: "flex h-[min(720px,calc(100dvh-4rem))] flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-3xl"
				}
				data-composer-dialog=""
				dialogStyle={aboveKeyboard(keyboard)}
				finalFocus={leaveFocus}
				initialFocus={leaveFocus}
				// The composer's own row of buttons has one, except on phones.
				showCloseButton={phone}
			>
				<ComposerSlot
					className="flex min-h-0 flex-1 flex-col"
					host={host}
					onPlaced={onPlaced}
					picture={picture}
					shown={open}
				/>
			</CredenzaContent>
		</Credenza>
	);
}
