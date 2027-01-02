"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";

/**
 * A picture of the composer, to stay in the dialog while it fades out: the
 * composer itself has moved back to the page by then, or is folded.
 */
export function pictureOf(host: HTMLElement): HTMLElement {
	const picture = host.cloneNode(true) as HTMLElement;
	picture.inert = true;
	for (const named of picture.querySelectorAll("[id]")) {
		named.removeAttribute("id");
	}
	for (const field of picture.querySelectorAll("[contenteditable]")) {
		field.removeAttribute("contenteditable");
	}
	// A copy of a text box does not take along what was typed in it.
	const typed = host.querySelectorAll("textarea");
	for (const [index, copy] of picture.querySelectorAll("textarea").entries()) {
		copy.value = typed[index]?.value ?? "";
	}
	return picture;
}

/**
 * A place for the open composer. There is one composer, drawn into `host`,
 * and the place that is `shown` takes that element in. So its words, cursor,
 * photos and undo steps are the same ones in the dock and in the dialog.
 */
export function ComposerSlot({
	className,
	host,
	onPlaced,
	picture,
	shown = true,
}: {
	className?: string;
	host: HTMLElement;
	/** The composer is in place, and can have the cursor back. */
	onPlaced: () => void;
	/** What to show once the composer has left. */
	picture?: RefObject<HTMLElement | null>;
	shown?: boolean;
}) {
	const box = useRef<HTMLDivElement>(null);
	const placed = useRef(onPlaced);
	placed.current = onPlaced;
	useLayoutEffect(() => {
		if (shown) {
			box.current?.replaceChildren(host);
			placed.current();
		} else if (picture?.current) {
			box.current?.replaceChildren(picture.current);
		}
	}, [host, picture, shown]);
	return <div className={className} ref={box} />;
}
