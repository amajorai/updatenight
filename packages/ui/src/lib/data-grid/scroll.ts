import type { Table } from "@tanstack/react-table";
import type { NavigationDirection } from "@updatenight/ui/lib/data-grid/types";
import type * as React from "react";

export function getScrollDirection(
	direction: NavigationDirection
): "left" | "right" | "home" | "end" | undefined {
	if (
		direction === "left" ||
		direction === "right" ||
		direction === "home" ||
		direction === "end"
	) {
		return direction;
	}
	if (direction === "pageleft") {
		return "left";
	}
	if (direction === "pageright") {
		return "right";
	}
	return;
}

export function scrollCellIntoView<TData>(params: {
	container: HTMLDivElement;
	targetCell: HTMLDivElement;
	tableRef: React.RefObject<Table<TData> | null>;
	viewportOffset: number;
	direction?: "left" | "right" | "home" | "end";
	isRtl: boolean;
}): void {
	const { container, targetCell, tableRef, direction, viewportOffset, isRtl } =
		params;

	const containerRect = container.getBoundingClientRect();
	const cellRect = targetCell.getBoundingClientRect();

	const hasNegativeScroll = container.scrollLeft < 0;
	const isActuallyRtl = isRtl || hasNegativeScroll;

	const currentTable = tableRef.current;
	const leftPinnedColumns = currentTable?.getLeftVisibleLeafColumns() ?? [];
	const rightPinnedColumns = currentTable?.getRightVisibleLeafColumns() ?? [];

	const leftPinnedWidth = leftPinnedColumns.reduce(
		(sum, c) => sum + c.getSize(),
		0
	);
	const rightPinnedWidth = rightPinnedColumns.reduce(
		(sum, c) => sum + c.getSize(),
		0
	);

	const viewportLeft = isActuallyRtl
		? containerRect.left + rightPinnedWidth + viewportOffset
		: containerRect.left + leftPinnedWidth + viewportOffset;
	const viewportRight = isActuallyRtl
		? containerRect.right - leftPinnedWidth - viewportOffset
		: containerRect.right - rightPinnedWidth - viewportOffset;

	const isFullyVisible =
		cellRect.left >= viewportLeft && cellRect.right <= viewportRight;

	if (isFullyVisible) {
		return;
	}

	const isClippedLeft = cellRect.left < viewportLeft;
	const isClippedRight = cellRect.right > viewportRight;

	let scrollDelta = 0;

	if (direction) {
		const shouldScrollRight = isActuallyRtl
			? direction === "right" || direction === "home"
			: direction === "right" || direction === "end";

		if (shouldScrollRight) {
			scrollDelta = cellRect.right - viewportRight;
		} else {
			scrollDelta = -(viewportLeft - cellRect.left);
		}
	} else if (isClippedRight) {
		scrollDelta = cellRect.right - viewportRight;
	} else if (isClippedLeft) {
		scrollDelta = -(viewportLeft - cellRect.left);
	}

	container.scrollLeft += scrollDelta;
}

/**
 * Scrolls the grid vertically so a rendered row is not hidden behind the
 * sticky header or footer. `align` "end" brings the row's bottom edge into
 * view (moving down), "start" its top edge (moving up), "center" whichever
 * edge is clipped. Returns true when the grid scrolled.
 */
export function scrollRowIntoView(params: {
	align: "start" | "end" | "center";
	container: HTMLDivElement;
	footer: HTMLDivElement | null;
	header: HTMLDivElement | null;
	row: HTMLDivElement;
	viewportOffset: number;
}): boolean {
	const { align, container, footer, header, row, viewportOffset } = params;

	const containerRect = container.getBoundingClientRect();
	const headerHeight = header?.getBoundingClientRect().height ?? 0;
	const footerHeight = footer?.getBoundingClientRect().height ?? 0;
	const viewportTop = containerRect.top + headerHeight + viewportOffset;
	const viewportBottom = containerRect.bottom - footerHeight - viewportOffset;

	const rowRect = row.getBoundingClientRect();
	if (rowRect.top >= viewportTop && rowRect.bottom <= viewportBottom) {
		return false;
	}

	const alignEnd =
		align === "end" || (align === "center" && rowRect.top >= viewportTop);
	if (alignEnd) {
		container.scrollTop += rowRect.bottom - viewportBottom;
	} else {
		container.scrollTop -= viewportTop - rowRect.top;
	}
	return true;
}
