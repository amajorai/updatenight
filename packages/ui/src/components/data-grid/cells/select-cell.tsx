"use client";

import { Badge, StatusBadge } from "@updatenight/ui/components/badge";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import { SelectField } from "@updatenight/ui/components/select-field";
import { TypeBadge } from "@updatenight/ui/components/type-badge";
import {
	useCellDraft,
	useCellEditing,
} from "@updatenight/ui/hooks/data-grid/use-cell-editing";
import { getDataGridColumnLabel } from "@updatenight/ui/lib/data-grid/column-label";
import type {
	CellSelectOption,
	DataGridCellProps,
} from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

/** The option of a cell: a status or a type with its mark, or a word. */
function OptionBadge({
	label,
	state,
	type,
}: Pick<CellSelectOption, "label" | "state" | "type">) {
	if (state) {
		return (
			<StatusBadge className="max-w-full" state={state}>
				{label}
			</StatusBadge>
		);
	}
	if (type) {
		return (
			<TypeBadge className="max-w-full" type={type}>
				{label}
			</TypeBadge>
		);
	}
	return (
		<Badge className="max-w-full">
			<span className="truncate">{label}</span>
		</Badge>
	);
}

export function SelectCell<TData>(props: DataGridCellProps<TData>) {
	const { cell, isEditing } = props;
	const initialValue = cell.getValue() as string;
	const [value, setValue] = useCellDraft(initialValue, (source) => source);
	const cellOpts = cell.column.columnDef.meta?.cell;
	const options = React.useMemo(
		() => (cellOpts?.variant === "select" ? cellOpts.options : []),
		[cellOpts]
	);
	const optionByValue = React.useMemo(
		() => new Map(options.map((option) => [option.value, option])),
		[options]
	);

	const { onOpenChange, onWrapperKeyDown, saveValue, stopEditing } =
		useCellEditing(props, {
			onCancel: () => {
				setValue(initialValue);
				stopEditing();
			},
		});

	const onValueChange = React.useCallback(
		(newValue: string) => {
			if (props.readOnly) {
				return;
			}
			setValue(newValue);
			saveValue(newValue);
			stopEditing();
		},
		[props.readOnly, setValue, saveValue, stopEditing]
	);

	const option = optionByValue.get(value);
	const displayLabel = option?.label ?? value;

	return (
		<DataGridCellWrapper<TData> {...props} onKeyDown={onWrapperKeyDown}>
			{isEditing && (
				<SelectField
					aria-label={getDataGridColumnLabel(cell.column)}
					className="w-full"
					onOpenChange={onOpenChange}
					onValueChange={onValueChange}
					open={isEditing}
					options={options}
					size="sm"
					triggerClassName="w-fit max-w-full border-none bg-secondary px-1.5 py-px font-medium text-xs shadow-none focus-visible:ring-0 data-[size=sm]:h-auto dark:bg-secondary [&_svg]:hidden"
					value={value}
				/>
			)}
			{!isEditing && displayLabel && (
				<OptionBadge
					label={displayLabel}
					state={option?.state}
					type={option?.type}
				/>
			)}
		</DataGridCellWrapper>
	);
}
