"use client";

import { type RefObject, useCallback, useEffect, useRef } from "react";

/** Where the cursor was in the words, or what was selected in them. */
export interface Cursor {
	anchor: Node;
	anchorOffset: number;
	focus: Node;
	focusOffset: number;
}

/**
 * Room kept between the cursor and the edge of the box that scrolls: the words
 * there fade out (packages/ui/src/lib/scroll-fade.ts).
 */
const CURSOR_GAP = 24;

/**
 * Remembers the last selection in the editor inside `host`. The browser drops
 * it when the editor moves to another place on the page.
 */
export function useLastCursor(host: HTMLElement | null): {
	last: RefObject<Cursor | null>;
	/** Looks again now: the browser tells of a move a moment later. */
	remember: () => void;
} {
	const last = useRef<Cursor | null>(null);
	const remember = useCallback(() => {
		const now = window.getSelection();
		if (
			now?.anchorNode &&
			now.focusNode &&
			host?.contains(now.anchorNode) &&
			host.contains(now.focusNode)
		) {
			last.current = {
				anchor: now.anchorNode,
				anchorOffset: now.anchorOffset,
				focus: now.focusNode,
				focusOffset: now.focusOffset,
			};
		}
	}, [host]);
	useEffect(() => {
		document.addEventListener("selectionchange", remember);
		return () => document.removeEventListener("selectionchange", remember);
	}, [remember]);
	return { last, remember };
}

/**
 * Scrolls the words, and nothing else, until the cursor is in view and clear
 * of the faded edges. The editor calls it after every letter.
 */
export function showCursor() {
	const selection = window.getSelection();
	const focusNode = selection?.focusNode;
	const from =
		focusNode instanceof Element ? focusNode : focusNode?.parentElement;
	const scroller = from?.closest<HTMLElement>(".overflow-y-auto");
	if (!(selection && scroller && from && focusNode)) {
		return;
	}
	const spot = document.createRange();
	spot.setStart(focusNode, selection.focusOffset);
	let cursor = spot.getBoundingClientRect();
	if (cursor.height === 0) {
		// On an empty line there is no letter to measure.
		cursor = from.getBoundingClientRect();
	}
	const box = scroller.getBoundingClientRect();
	if (cursor.bottom + CURSOR_GAP > box.bottom) {
		scroller.scrollTop += cursor.bottom - box.bottom + CURSOR_GAP;
	} else if (cursor.top - CURSOR_GAP < box.top) {
		scroller.scrollTop -= box.top - cursor.top + CURSOR_GAP;
	}
}

/**
 * Puts the cursor back where it was, or at the end of the words when that
 * place is gone. The field has the focus already.
 */
export function placeCursor(field: HTMLElement, cursor: Cursor | null) {
	const selection = window.getSelection();
	if (!selection) {
		return;
	}
	if (cursor && field.contains(cursor.anchor) && field.contains(cursor.focus)) {
		try {
			selection.setBaseAndExtent(
				cursor.anchor,
				cursor.anchorOffset,
				cursor.focus,
				cursor.focusOffset
			);
			showCursor();
			return;
		} catch {
			// The words got shorter since: the end will do.
		}
	}
	selection.selectAllChildren(field);
	selection.collapseToEnd();
}
