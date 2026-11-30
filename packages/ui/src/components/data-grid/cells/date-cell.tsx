"use client";

import { Calendar } from "@updatenight/ui/components/calendar";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "@updatenight/ui/components/popover";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
import {
	formatDateForDisplay,
	formatDateToString,
	parseLocalDate,
} from "@updatenight/ui/lib/data-grid/values";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

export function DateCell<TData>({
	cell,
	tableMeta,
	rowIndex,
	columnId,
	rowHeight,
	isFocused,
	isEditing,
	isSelected,
	isSearchMatch,
	isActiveSearchMatch,
	readOnly,
}: DataGridCellProps<TData>) {
	const initialValue = cell.getValue() as string;
	const [value, setValue] = React.useState(initialValue ?? "");
	const containerRef = React.useRef<HTMLDivElement>(null);

	const prevInitialValueRef = React.useRef(initialValue);
	if (initialValue !== prevInitialValueRef.current) {
		prevInitialValueRef.current = initialValue;
		setValue(initialValue ?? "");
	}

	// Parse date as local time to avoid timezone shifts
	const selectedDate = value ? (parseLocalDate(value) ?? undefined) : undefined;

	const onDateSelect = React.useCallback(
		(date: Date | undefined) => {
			if (!date || readOnly) {
				return;
			}

			// Format using local date components to avoid timezone issues
			const formattedDate = formatDateToString(date);
			setValue(formattedDate);
			tableMeta?.onDataUpdate?.({ rowIndex, columnId, value: formattedDate });
			tableMeta?.onCellEditingStop?.();
		},
		[tableMeta, rowIndex, columnId, readOnly]
	);

	const onOpenChange = React.useCallback(
		(open: boolean) => {
			if (open && !readOnly) {
				tableMeta?.onCellEditingStart?.(rowIndex, columnId);
			} else {
				tableMeta?.onCellEditingStop?.();
			}
		},
		[tableMeta, rowIndex, columnId, readOnly]
	);

	const onWrapperKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (isEditing && event.key === "Escape") {
				event.preventDefault();
				setValue(initialValue);
				tableMeta?.onCellEditingStop?.();
			} else if (isFocused && event.key === "Tab") {
				event.preventDefault();
				tableMeta?.onCellEditingStop?.({
					direction: event.shiftKey ? "left" : "right",
				});
			}
		},
		[isEditing, isFocused, initialValue, tableMeta]
	);

	return (
		<DataGridCellWrapper<TData>
			cell={cell}
			columnId={columnId}
			isActiveSearchMatch={isActiveSearchMatch}
			isEditing={isEditing}
			isFocused={isFocused}
			isSearchMatch={isSearchMatch}
			isSelected={isSelected}
			onKeyDown={onWrapperKeyDown}
			readOnly={readOnly}
			ref={containerRef}
			rowHeight={rowHeight}
			rowIndex={rowIndex}
			tableMeta={tableMeta}
		>
			<Popover onOpenChange={onOpenChange} open={isEditing}>
				<PopoverAnchor render={<span data-slot="grid-cell-content" />}>
					{formatDateForDisplay(value)}
				</PopoverAnchor>
				{isEditing && (
					<PopoverContent
						align="start"
						alignOffset={-8}
						className="w-auto p-0"
						data-grid-cell-editor=""
					>
						<Calendar
							autoFocus
							captionLayout="dropdown"
							defaultMonth={selectedDate ?? new Date()}
							mode="single"
							onSelect={onDateSelect}
							selected={selectedDate}
						/>
					</PopoverContent>
				)}
			</Popover>
		</DataGridCellWrapper>
	);
}
