"use client";

import { type RefObject, useCallback, useLayoutEffect, useRef } from "react";
import { scroller, viewTop } from "./use-feed-spot";

/** A row of the feed and where its top was on screen. */
interface HeldRow {
	row: HTMLElement;
	top: number;
}

/** The row being read, or null while the first row still shows. */
function readRow(root: HTMLElement): HeldRow | null {
	const top = viewTop(scroller(root));
	const rows = [...root.querySelectorAll<HTMLElement>("article")];
	const at = rows.findIndex((row) => row.getBoundingClientRect().bottom > top);
	const row = rows[at];
	return row && at > 0 ? { row, top: row.getBoundingClientRect().top } : null;
}

/**
 * Keeps the row being read where it is on screen while rows come in above it.
 * A new post also moves the stories between the posts, and then the browser
 * loses the place by itself. Call what it returns right before the rows
 * change; the next render puts the row back. With the first row in view
 * nothing is held, so what is new shows on top.
 */
export function useHoldRow(root: RefObject<HTMLElement | null>): () => void {
	const held = useRef<HeldRow | null>(null);

	useLayoutEffect(() => {
		const kept = held.current;
		held.current = null;
		if (kept?.row.isConnected && root.current) {
			const moved = kept.row.getBoundingClientRect().top - kept.top;
			if (Math.abs(moved) > 1) {
				scroller(root.current).scrollTop += moved;
			}
		}
	});

	return useCallback(() => {
		held.current = root.current && readRow(root.current);
	}, [root]);
}
