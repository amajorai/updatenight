import type { Column } from "@tanstack/react-table";
import type {
	Direction,
	RowHeightValue,
} from "@updatenight/ui/lib/data-grid/types";
import type * as React from "react";

export function getRowHeightValue(rowHeight: RowHeightValue): number {
	const rowHeightMap: Record<RowHeightValue, number> = {
		short: 36,
		medium: 56,
		tall: 76,
		"extra-tall": 96,
	};

	return rowHeightMap[rowHeight];
}

export function getLineCount(rowHeight: RowHeightValue): number {
	const lineCountMap: Record<RowHeightValue, number> = {
		short: 1,
		medium: 2,
		tall: 3,
		"extra-tall": 4,
	};

	return lineCountMap[rowHeight];
}

export function getColumnBorderVisibility<TData>(params: {
	column: Column<TData>;
	nextColumn?: Column<TData>;
	isLastColumn: boolean;
}): {
	showEndBorder: boolean;
	showStartBorder: boolean;
} {
	const { column, nextColumn, isLastColumn } = params;

	const isPinned = column.getIsPinned();
	const isFirstRightPinnedColumn =
		isPinned === "right" && column.getIsFirstColumn("right");
	const isLastRightPinnedColumn =
		isPinned === "right" && column.getIsLastColumn("right");

	const nextIsPinned = nextColumn?.getIsPinned();
	const isBeforeRightPinned =
		nextIsPinned === "right" && nextColumn?.getIsFirstColumn("right");

	const showEndBorder =
		!isBeforeRightPinned && (isLastColumn || !isLastRightPinnedColumn);

	const showStartBorder = isFirstRightPinnedColumn;

	return {
		showEndBorder,
		showStartBorder,
	};
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: pinning style logic
export function getColumnPinningStyle<TData>(params: {
	column: Column<TData>;
	withBorder?: boolean;
	dir?: Direction;
}): React.CSSProperties {
	const { column, dir = "ltr", withBorder = false } = params;

	const isPinned = column.getIsPinned();
	const isLastLeftPinnedColumn =
		isPinned === "left" && column.getIsLastColumn("left");
	const isFirstRightPinnedColumn =
		isPinned === "right" && column.getIsFirstColumn("right");

	const isRtl = dir === "rtl";

	const leftPosition =
		isPinned === "left" ? `${column.getStart("left")}px` : undefined;
	const rightPosition =
		isPinned === "right" ? `${column.getAfter("right")}px` : undefined;

	let boxShadow: string | undefined;
	if (withBorder) {
		if (isLastLeftPinnedColumn) {
			boxShadow = isRtl
				? "4px 0 4px -4px var(--border) inset"
				: "-4px 0 4px -4px var(--border) inset";
		} else if (isFirstRightPinnedColumn) {
			boxShadow = isRtl
				? "-4px 0 4px -4px var(--border) inset"
				: "4px 0 4px -4px var(--border) inset";
		}
	}

	return {
		boxShadow,
		left: isRtl ? rightPosition : leftPosition,
		right: isRtl ? leftPosition : rightPosition,
		opacity: isPinned ? 0.97 : 1,
		position: isPinned ? "sticky" : "relative",
		background: isPinned ? "var(--background)" : "var(--background)",
		width: column.getSize(),
		zIndex: isPinned ? 1 : undefined,
	};
}
