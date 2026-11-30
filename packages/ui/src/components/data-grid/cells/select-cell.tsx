"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@updatenight/ui/components/select";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

export function SelectCell<TData>({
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
	const [value, setValue] = React.useState(initialValue);
	const containerRef = React.useRef<HTMLDivElement>(null);
	const cellOpts = cell.column.columnDef.meta?.cell;
	const options = React.useMemo(
		() => (cellOpts?.variant === "select" ? cellOpts.options : []),
		[cellOpts]
	);
	const optionByValue = React.useMemo(
		() => new Map(options.map((option) => [option.value, option])),
		[options]
	);

	const prevInitialValueRef = React.useRef(initialValue);
	if (initialValue !== prevInitialValueRef.current) {
		prevInitialValueRef.current = initialValue;
		setValue(initialValue);
	}

	const onValueChange = React.useCallback(
		(newValue: string | null) => {
			if (readOnly || newValue === null) {
				return;
			}
			setValue(newValue);
			tableMeta?.onDataUpdate?.({ rowIndex, columnId, value: newValue });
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

	const displayLabel = optionByValue.get(value)?.label ?? value;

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
			{isEditing && (
				<Select
					onOpenChange={onOpenChange}
					onValueChange={onValueChange}
					open={isEditing}
					value={value}
				>
					<SelectTrigger
						className="size-full items-start border-none p-0 shadow-none focus-visible:ring-0 dark:bg-transparent [&_svg]:hidden"
						size="sm"
					>
						{displayLabel ? (
							<Badge
								className="whitespace-pre-wrap px-1.5 py-px"
								variant="secondary"
							>
								<SelectValue />
							</Badge>
						) : (
							<SelectValue />
						)}
					</SelectTrigger>
					<SelectContent
						// compensate for the wrapper padding
						align="start"
						alignOffset={-8}
						className="min-w-[calc(var(--radix-select-trigger-width)+16px)]"
						data-grid-cell-editor=""
						sideOffset={-8}
					>
						{options.map((option) => (
							<SelectItem key={option.value} value={option.value}>
								{option.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			)}
			{!isEditing && displayLabel && (
				<Badge
					className="whitespace-pre-wrap px-1.5 py-px"
					data-slot="grid-cell-content"
					variant="secondary"
				>
					{displayLabel}
				</Badge>
			)}
		</DataGridCellWrapper>
	);
}
