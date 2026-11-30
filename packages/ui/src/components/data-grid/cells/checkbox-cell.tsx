"use client";

import { Checkbox } from "@updatenight/ui/components/checkbox";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

export function CheckboxCell<TData>({
	cell,
	tableMeta,
	rowIndex,
	columnId,
	rowHeight,
	isFocused,
	isSelected,
	isSearchMatch,
	isActiveSearchMatch,
	readOnly,
}: Omit<DataGridCellProps<TData>, "isEditing">) {
	const initialValue = cell.getValue() as boolean;
	const [value, setValue] = React.useState(Boolean(initialValue));
	const containerRef = React.useRef<HTMLDivElement>(null);

	const prevInitialValueRef = React.useRef(initialValue);
	if (initialValue !== prevInitialValueRef.current) {
		prevInitialValueRef.current = initialValue;
		setValue(Boolean(initialValue));
	}

	const onCheckedChange = React.useCallback(
		(checked: boolean) => {
			if (readOnly) {
				return;
			}
			setValue(checked);
			tableMeta?.onDataUpdate?.({ rowIndex, columnId, value: checked });
		},
		[tableMeta, rowIndex, columnId, readOnly]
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
			} else if (isFocused && event.key === "Tab") {
				event.preventDefault();
				tableMeta?.onCellEditingStop?.({
					direction: event.shiftKey ? "left" : "right",
				});
			}
		},
		[isFocused, value, onCheckedChange, tableMeta, readOnly]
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

	const onCheckboxClick = React.useCallback((event: React.MouseEvent) => {
		event.stopPropagation();
	}, []);

	const onCheckboxMouseDown = React.useCallback(
		(event: { stopPropagation: () => void }) => {
			event.stopPropagation();
		},
		[]
	);

	const onCheckboxDoubleClick = React.useCallback(
		(event: { stopPropagation: () => void }) => {
			event.stopPropagation();
		},
		[]
	);

	return (
		<DataGridCellWrapper<TData>
			cell={cell}
			className="flex size-full justify-center"
			columnId={columnId}
			isActiveSearchMatch={isActiveSearchMatch}
			isEditing={false}
			isFocused={isFocused}
			isSearchMatch={isSearchMatch}
			isSelected={isSelected}
			onClick={onWrapperClick}
			onKeyDown={onWrapperKeyDown}
			readOnly={readOnly}
			ref={containerRef}
			rowHeight={rowHeight}
			rowIndex={rowIndex}
			tableMeta={tableMeta}
		>
			<Checkbox
				checked={value}
				disabled={readOnly}
				onCheckedChange={onCheckedChange}
				onClick={onCheckboxClick}
				onDoubleClick={onCheckboxDoubleClick}
				onMouseDown={onCheckboxMouseDown}
			/>
		</DataGridCellWrapper>
	);
}
