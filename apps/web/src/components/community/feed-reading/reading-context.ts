"use client";

import { createContext, useContext } from "react";

/** What a list in time order gives its rows. */
export interface ReadingRows {
	/** Rows another list shows already. */
	hidden: ReadonlySet<string> | null;
	/** The row under the "You're all caught up" line. */
	lineKey: string | null;
	/** Watches a row, to know when it was read. Gives back what stops it. */
	watch: (key: string, row: HTMLElement) => () => void;
}

/** Null in a list that keeps no reading place. */
export const ReadingRowsContext = createContext<ReadingRows | null>(null);

/** The rows of this list that another one shows already. */
export const useHiddenRows = () =>
	useContext(ReadingRowsContext)?.hidden ?? null;

/** The rows between the top of the feed and a place far down. */
export interface ReadingGap {
	/** Keeps the rows under the gap in place; called before it loads more. */
	hold: () => void;
	/** Some are not loaded yet: the two lists do not meet. */
	open: boolean;
}

export const ReadingGapContext = createContext<ReadingGap | null>(null);

export const useReadingGap = () => useContext(ReadingGapContext);
