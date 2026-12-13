"use client";

import { Calendar } from "@updatenight/ui/components/calendar";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import {
	PopoverDrawer,
	PopoverDrawerAnchor,
	PopoverDrawerContent,
} from "@updatenight/ui/components/popover-drawer";
import {
	useCellDraft,
	useCellEditing,
} from "@updatenight/ui/hooks/data-grid/use-cell-editing";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
import {
	formatDateForDisplay,
	formatDateToString,
	parseLocalDate,
} from "@updatenight/ui/lib/data-grid/values";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

export function DateCell<TData>(props: DataGridCellProps<TData>) {
	const { cell, isEditing } = props;
	const initialValue = cell.getValue() as string;
	const [value, setValue] = useCellDraft(
		initialValue,
		(source) => source ?? ""
	);

	// Parse date as local time to avoid timezone shifts
	const selectedDate = value ? (parseLocalDate(value) ?? undefined) : undefined;

	const { onOpenChange, onWrapperKeyDown, saveValue, stopEditing } =
		useCellEditing(props, {
			onCancel: () => {
				setValue(initialValue ?? "");
				stopEditing();
			},
		});

	const onDateSelect = React.useCallback(
		(date: Date | undefined) => {
			if (!date || props.readOnly) {
				return;
			}

			// Format using local date components to avoid timezone issues
			const formattedDate = formatDateToString(date);
			setValue(formattedDate);
			saveValue(formattedDate);
			stopEditing();
		},
		[props.readOnly, setValue, saveValue, stopEditing]
	);

	return (
		<DataGridCellWrapper<TData> {...props} onKeyDown={onWrapperKeyDown}>
			<PopoverDrawer onOpenChange={onOpenChange} open={isEditing}>
				<PopoverDrawerAnchor render={<span data-slot="grid-cell-content" />}>
					{formatDateForDisplay(value)}
				</PopoverDrawerAnchor>
				{isEditing && (
					<PopoverDrawerContent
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
					</PopoverDrawerContent>
				)}
			</PopoverDrawer>
		</DataGridCellWrapper>
	);
}
