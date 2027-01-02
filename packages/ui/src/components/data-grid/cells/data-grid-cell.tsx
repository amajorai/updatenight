"use client";

import { CheckboxCell } from "@updatenight/ui/components/data-grid/cells/checkbox-cell";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import { DateCell } from "@updatenight/ui/components/data-grid/cells/date-cell";
import { FileCell } from "@updatenight/ui/components/data-grid/cells/file-cell";
import { LongTextCell } from "@updatenight/ui/components/data-grid/cells/long-text-cell";
import { MultiSelectCell } from "@updatenight/ui/components/data-grid/cells/multi-select-cell";
import { NumberCell } from "@updatenight/ui/components/data-grid/cells/number-cell";
import { SelectCell } from "@updatenight/ui/components/data-grid/cells/select-cell";
import { ShortTextCell } from "@updatenight/ui/components/data-grid/cells/short-text-cell";
import { UrlCell } from "@updatenight/ui/components/data-grid/cells/url-cell";
import { flexRender } from "@updatenight/ui/lib/data-grid/render";
import type {
	CellOpts,
	DataGridCellProps,
} from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

const CELL_COMPONENTS: Record<
	CellOpts["variant"],
	// biome-ignore lint/suspicious/noExplicitAny: each variant component is generic over the row type
	React.ComponentType<DataGridCellProps<any>>
> = {
	"short-text": ShortTextCell,
	"long-text": LongTextCell,
	number: NumberCell,
	url: UrlCell,
	checkbox: CheckboxCell,
	select: SelectCell,
	"multi-select": MultiSelectCell,
	date: DateCell,
	file: FileCell,
};

/** Whether a cell would draw the same again, so it can be left as it is. */
export function drawsTheSame<TData>(
	prev: DataGridCellProps<TData>,
	next: DataGridCellProps<TData>
): boolean {
	// Fast path: check stable primitive props first
	if (prev.isFocused !== next.isFocused) {
		return false;
	}
	if (prev.isEditing !== next.isEditing) {
		return false;
	}
	if (prev.isSelected !== next.isSelected) {
		return false;
	}
	if (prev.isSearchMatch !== next.isSearchMatch) {
		return false;
	}
	if (prev.isActiveSearchMatch !== next.isActiveSearchMatch) {
		return false;
	}
	if (prev.readOnly !== next.readOnly) {
		return false;
	}
	if (prev.rowIndex !== next.rowIndex) {
		return false;
	}
	if (prev.columnId !== next.columnId) {
		return false;
	}
	if (prev.rowHeight !== next.rowHeight) {
		return false;
	}

	// A cell can show other fields than the one its column is named after, so
	// any change of the row counts. A changed row is a new object, and
	// getValue() would be a new call on every render.
	if (prev.cell.row.original !== next.cell.row.original) {
		return false;
	}

	// Check cell/row identity
	if (prev.cell.row.id !== next.cell.row.id) {
		return false;
	}

	return true;
}

export const DataGridCell = React.memo(
	DataGridCellImpl,
	drawsTheSame
) as typeof DataGridCellImpl;

function DataGridCellImpl<TData>(props: DataGridCellProps<TData>) {
	const { cell } = props;
	const variant = cell.column.columnDef.meta?.cell?.variant;

	// A column without a cell variant renders its own cell content inside the
	// shared cell shell, so focus, selection and search highlight still apply.
	if (!variant && cell.column.columnDef.cell) {
		return (
			<DataGridCellWrapper {...props}>
				{flexRender(cell.column.columnDef.cell, cell.getContext())}
			</DataGridCellWrapper>
		);
	}

	const Comp = CELL_COMPONENTS[variant ?? "short-text"] ?? ShortTextCell;

	return <Comp {...props} />;
}
