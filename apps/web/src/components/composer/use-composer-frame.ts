"use client";

import {
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { useLastCursor } from "./composer-cursor";
import { setComposerSize, useComposerSize } from "./composer-size";
import { pictureOf } from "./composer-slot";
import { focusField } from "./dock-helpers";

/** A key that closed a list of choices is not for the dialog under it. */
const SAME_KEY_MS = 50;

/**
 * Where the composer stands: folded to its pill, open in the dock, or open in
 * the dialog. The open composer of a signed-in person is drawn into one
 * element, `host`, which moves between the dock and the dialog.
 */
export function useComposerFrame({
	dock,
	signedIn,
}: {
	dock: RefObject<HTMLDivElement | null>;
	signedIn: boolean;
}) {
	const [host] = useState(() => {
		if (typeof document === "undefined") {
			return null;
		}
		const element = document.createElement("div");
		element.className = "contents";
		return element;
	});
	const [open, setOpen] = useState(false);
	// The dialog, closed, is no part of the page the server drew.
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const size = useComposerSize();
	const expanded = open && signedIn && size === "expanded";
	const cursor = useLastCursor(host);
	const pill = useRef<HTMLButtonElement>(null);
	const picture = useRef<HTMLElement | null>(null);

	// Which list of choices is open, if any. It sits outside the composer, so
	// the dock must not fold while it is open.
	const choosing = useRef<string | null>(null);
	const choseAt = useRef(Number.NEGATIVE_INFINITY);
	const [held, setHeld] = useState(false);
	const hold = (choice: string) => (on: boolean) => {
		if (on) {
			choosing.current = choice;
		} else if (choosing.current === choice) {
			choosing.current = null;
			choseAt.current = performance.now();
		}
		setHeld(choosing.current !== null);
	};

	// Sending waits for the server, and the composer may move meanwhile.
	const latest = useRef({ expanded });
	latest.current = { expanded };

	// Escape folded the dock, or the dialog closed: the focus goes back to the
	// pill.
	const refocusPill = useRef(false);
	useEffect(() => {
		if (!open && refocusPill.current) {
			refocusPill.current = false;
			pill.current?.focus();
		}
	}, [open]);

	/** Puts the cursor in the box, at the end of its words. */
	const focusBox = useCallback(
		() => focusField(signedIn ? host : dock.current),
		[dock, host, signedIn]
	);
	/** Opens the composer where it stood last, with the cursor in its box. */
	const show = useCallback(() => {
		setOpen(true);
		focusBox();
	}, [focusBox]);

	const leavePicture = () => {
		if (latest.current.expanded && host) {
			picture.current = pictureOf(host);
		}
	};

	return {
		choosing,
		/**
		 * Folds the composer to its pill, with the draft kept. `focus` says
		 * where the cursor goes: to the pill, or nowhere, as when a page or the
		 * chat opens. Without it, only a dialog gives the focus to the pill.
		 */
		close(focus?: "pill" | "elsewhere") {
			leavePicture();
			refocusPill.current =
				focus === "pill" || (focus === undefined && latest.current.expanded);
			setOpen(false);
		},
		expanded,
		focusBox,
		held,
		hold,
		host,
		/** Whether an element is in the composer, wherever that stands. */
		inside: (target: EventTarget | null) =>
			target instanceof Node &&
			Boolean(dock.current?.contains(target) || host?.contains(target)),
		/** Whether the dialog may close, or the key was for a list on top. */
		mayClose: () =>
			choosing.current === null &&
			performance.now() - choseAt.current > SAME_KEY_MS,
		mounted,
		/** The cursor goes where it was, as when the composer changed places. */
		onPlaced: () => focusField(host, cursor.last.current),
		open,
		picture,
		pill,
		show,
		/** Moves the open composer to the dialog, or back to the dock. */
		toggleSize() {
			cursor.remember();
			leavePicture();
			setComposerSize(expanded ? "dock" : "expanded");
		},
	};
}
