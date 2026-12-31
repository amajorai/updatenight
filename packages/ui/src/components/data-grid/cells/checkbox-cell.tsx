"use client";

import { Checkbox } from "@updatenight/ui/components/checkbox";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import {
	useCellDraft,
	useCellEditing,
} from "@updatenight/ui/hooks/data-grid/use-cell-editing";
import { getDataGridColumnLabel } from "@updatenight/ui/lib/data-grid/column-label";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

function stopPropagation(event: { stopPropagation: () => void }) {
	event.stopPropagation();
}

/** A checkbox cell never enters editing: Space, Enter or a click toggles it. */
export function CheckboxCell<TData>(
	props: Omit<DataGridCellProps<TData>, "isEditing">
) {
	const { cell, isFocused, readOnly } = props;
	const [value, setValue] = useCellDraft(cell.getValue() as boolean, Boolean);
	const { saveValue } = useCellEditing({ ...props, isEditing: false });

	const onCheckedChange = React.useCallback(
		(checked: boolean) => {
			if (readOnly) {
				return;
			}
			setValue(checked);
			saveValue(checked);
		},
		[readOnly, setValue, saveValue]
	);

	const onWrapperKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (
				isFocused &&
				!readOnly &&
				(event.key === " " || event.key === "Enter")
			) {
				event.preventDefault();
				event.stopPropagation();
				onCheckedChange(!value);
			}
		},
		[isFocused, value, onCheckedChange, readOnly]
	);

	const onWrapperClick = React.useCallback(
		(event: React.MouseEvent) => {
			if (isFocused && !readOnly) {
				event.preventDefault();
				event.stopPropagation();
				onCheckedChange(!value);
			}
		},
		[isFocused, value, onCheckedChange, readOnly]
	);

	return (
		<DataGridCellWrapper<TData>
			{...props}
			className="flex size-full justify-center"
			isEditing={false}
			onClick={onWrapperClick}
			onKeyDown={onWrapperKeyDown}
		>
			<Checkbox
				aria-label={getDataGridColumnLabel(cell.column)}
				checked={value}
				disabled={readOnly}
				onCheckedChange={onCheckedChange}
				onClick={stopPropagation}
				onDoubleClick={stopPropagation}
				onMouseDown={stopPropagation}
			/>
		</DataGridCellWrapper>
	);
}
