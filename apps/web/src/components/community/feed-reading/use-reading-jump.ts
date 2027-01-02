"use client";

import type { ReadingMark } from "@updatenight/types";
import { type RefObject, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { jumpStep, type RowMark } from "@/src/lib/feed-reading/rows";
import type { FeedStatus } from "../feed-live/feed-rows";
import { landOnRow } from "./land-on-row";

/** The list the jump goes through: the top of the tab, or a place far down. */
export interface JumpList {
	done: boolean;
	loadMore: () => void;
	rows: readonly RowMark[];
	status: FeedStatus;
}

/**
 * The way to the kept place: it loads the rows between, page by page, and
 * lands on the row. The reader who scrolls meanwhile stays where they are.
 */
export function useReadingJump({
	far,
	list,
	onFar,
	onLand,
	root,
	stopped,
}: {
	/** The place is too far down to load every row on the way. */
	far: boolean;
	list: JumpList;
	/** Opens the tab at the place; null when it is open there already. */
	onFar: ((from: string) => void) | null;
	onLand: () => void;
	root: RefObject<HTMLElement | null>;
	stopped: ReadingMark | null;
}) {
	const [busy, setBusy] = useState(false);
	const { done, loadMore, rows, status } = list;

	useEffect(() => {
		if (!(busy && stopped)) {
			return;
		}
		const step = jumpStep({ done, far, rows, status, stopped });
		if (step.kind === "load") {
			loadMore();
		} else if (step.kind === "far" && onFar) {
			onFar(stopped.at);
		} else if (step.kind === "land") {
			setBusy(false);
			onLand();
			const row = root.current?.querySelector<HTMLElement>(
				`[data-reading-row="${step.row.key}"]`
			);
			if (row) {
				landOnRow(row);
			}
		} else if (step.kind !== "wait") {
			setBusy(false);
			toast.error("Could not load the posts on the way. Try again.");
		}
	}, [busy, done, far, loadMore, onFar, onLand, root, rows, status, stopped]);

	useEffect(() => {
		if (!busy) {
			return;
		}
		const cancel = () => setBusy(false);
		window.addEventListener("wheel", cancel, { passive: true });
		window.addEventListener("touchmove", cancel, { passive: true });
		return () => {
			window.removeEventListener("wheel", cancel);
			window.removeEventListener("touchmove", cancel);
		};
	}, [busy]);

	return { busy, go: useCallback(() => setBusy(true), []) };
}
