import type { ColumnDef } from "@tanstack/react-table";
import {
	HORIZONTAL_PAGE_SIZE,
	NON_NAVIGABLE_COLUMN_IDS,
} from "@updatenight/ui/lib/data-grid/constants";
import type {
	CellPosition,
	NavigationDirection,
} from "@updatenight/ui/lib/data-grid/types";

/** Rows moved by PageUp and PageDown when the visible row count is unknown. */
export const DEFAULT_ROW_PAGE_SIZE = 10;

/** Directions that Shift extends a cell range in (one step or to the row edge). */
export const RANGE_EXTEND_DIRECTIONS: ReadonlySet<NavigationDirection> =
	new Set(["up", "down", "left", "right", "home", "end"]);

const TOWARDS_END_DIRECTIONS: ReadonlySet<NavigationDirection> = new Set([
	"down",
	"pagedown",
	"ctrl+down",
	"ctrl+end",
]);

const TOWARDS_START_DIRECTIONS: ReadonlySet<NavigationDirection> = new Set([
	"up",
	"pageup",
	"ctrl+up",
	"ctrl+home",
]);

/** The ids of the column definitions, in order (id, else accessorKey). */
export function getColumnIds<TData>(columns: ColumnDef<TData>[]): string[] {
	return columns
		.map((c) => {
			if (c.id) {
				return c.id;
			}
			if ("accessorKey" in c) {
				return c.accessorKey as string;
			}
			return null;
		})
		.filter((id): id is string => Boolean(id));
}

/** The columns the focus can move to (not the select and actions columns). */
export function getNavigableColumnIds(columnIds: string[]): string[] {
	return columnIds.filter((id) => !NON_NAVIGABLE_COLUMN_IDS.has(id));
}

/** Where a row moved to by this direction should land in the viewport. */
export function getRowScrollAlign(
	direction: NavigationDirection
): "start" | "end" | "center" {
	if (TOWARDS_START_DIRECTIONS.has(direction)) {
		return "start";
	}
	if (TOWARDS_END_DIRECTIONS.has(direction)) {
		return "end";
	}
	return "center";
}

function getColumnStep(direction: "left" | "right", isRtl: boolean) {
	const towardsEnd = direction === "right";
	return towardsEnd !== isRtl ? 1 : -1;
}

interface GetNextCellPositionParams {
	direction: NavigationDirection;
	from: CellPosition;
	isRtl: boolean;
	navigableColumnIds: string[];
	rowCount: number;
	rowPageSize?: number;
}

/**
 * The one cell movement model of the grid: where the focus (or the moving end
 * of a range) goes for a navigation direction. Keyboard navigation, Shift
 * range extension and Ctrl+Shift range extension all use it.
 */
export function getNextCellPosition({
	direction,
	from,
	isRtl,
	navigableColumnIds,
	rowCount,
	rowPageSize = DEFAULT_ROW_PAGE_SIZE,
}: GetNextCellPositionParams): CellPosition {
	const lastRowIndex = Math.max(0, rowCount - 1);
	const colIndex = navigableColumnIds.indexOf(from.columnId);
	const firstColumnId = navigableColumnIds[0] ?? from.columnId;
	const lastColumnId = navigableColumnIds.at(-1) ?? from.columnId;

	const moveColumn = (step: number, clampToEdge = false) => {
		const targetIndex = colIndex + step;
		if (clampToEdge) {
			const clamped = Math.min(
				navigableColumnIds.length - 1,
				Math.max(0, targetIndex)
			);
			return navigableColumnIds[clamped] ?? from.columnId;
		}
		if (targetIndex < 0 || targetIndex >= navigableColumnIds.length) {
			return from.columnId;
		}
		return navigableColumnIds[targetIndex] ?? from.columnId;
	};

	switch (direction) {
		case "up":
			return { ...from, rowIndex: Math.max(0, from.rowIndex - 1) };
		case "down":
			return { ...from, rowIndex: Math.min(lastRowIndex, from.rowIndex + 1) };
		case "left":
		case "right":
			return {
				...from,
				columnId: moveColumn(getColumnStep(direction, isRtl)),
			};
		case "home":
			return { ...from, columnId: firstColumnId };
		case "end":
			return { ...from, columnId: lastColumnId };
		case "ctrl+home":
			return { rowIndex: 0, columnId: firstColumnId };
		case "ctrl+end":
			return { rowIndex: lastRowIndex, columnId: lastColumnId };
		case "ctrl+up":
			return { ...from, rowIndex: 0 };
		case "ctrl+down":
			return { ...from, rowIndex: lastRowIndex };
		case "pageup":
			return { ...from, rowIndex: Math.max(0, from.rowIndex - rowPageSize) };
		case "pagedown":
			return {
				...from,
				rowIndex: Math.min(lastRowIndex, from.rowIndex + rowPageSize),
			};
		case "pageleft":
			return colIndex > 0
				? { ...from, columnId: moveColumn(-HORIZONTAL_PAGE_SIZE, true) }
				: from;
		case "pageright":
			return colIndex < navigableColumnIds.length - 1
				? { ...from, columnId: moveColumn(HORIZONTAL_PAGE_SIZE, true) }
				: from;
		default:
			return from;
	}
}
