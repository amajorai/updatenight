"use client";

import { Check } from "lucide-react";
import { type ReactNode, useCallback, useContext } from "react";
import { ReadingRowsContext } from "./reading-context";

/** Between the last new row and the newest one the reader saw before. */
function CaughtUpLine() {
	return (
		<p
			className="flex items-center justify-center gap-1.5 py-4 text-[13.5px] text-foreground/60"
			data-caught-up=""
		>
			<Check aria-hidden="true" className="size-4 shrink-0" />
			You're all caught up
		</p>
	);
}

/**
 * A row of the feed. In a list that keeps the reading place it is watched,
 * and the line stands above it where the new rows end.
 */
export function ReadingRow({
	children,
	rowKey,
}: {
	children: ReactNode;
	rowKey: string;
}) {
	const reading = useContext(ReadingRowsContext);
	const watch = reading?.watch;
	const ref = useCallback(
		(row: HTMLDivElement | null) => (row ? watch?.(rowKey, row) : undefined),
		[rowKey, watch]
	);
	if (!reading) {
		return children;
	}
	if (reading.hidden?.has(rowKey)) {
		return null;
	}
	return (
		<>
			{reading.lineKey === rowKey && <CaughtUpLine />}
			{/* A card the reader hid leaves nothing, and so does its box. */}
			<div className="empty:hidden" data-reading-row={rowKey} ref={ref}>
				{children}
			</div>
		</>
	);
}
