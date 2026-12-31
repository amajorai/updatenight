"use client";

import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import { Input } from "@updatenight/ui/components/input";
import {
	useCellDraft,
	useCellEditing,
	useEditingStart,
} from "@updatenight/ui/hooks/data-grid/use-cell-editing";
import { getDataGridColumnLabel } from "@updatenight/ui/lib/data-grid/column-label";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

function toNumberDraft(value: number | null | undefined): string {
	return String(value ?? "");
}

export function NumberCell<TData>(props: DataGridCellProps<TData>) {
	const { cell, isEditing } = props;
	const initialValue = cell.getValue() as number | null | undefined;
	const [value, setValue] = useCellDraft(initialValue, toNumberDraft);
	const inputRef = React.useRef<HTMLInputElement>(null);

	const cellOpts = cell.column.columnDef.meta?.cell;
	const numberCellOpts = cellOpts?.variant === "number" ? cellOpts : null;

	const { commit, onWrapperKeyDown } = useCellEditing(props, {
		commitOnEnter: true,
		initialValue,
		readDraft: () => (value === "" ? null : Number(value)),
		onCancel: () => {
			setValue(toNumberDraft(initialValue));
			inputRef.current?.blur();
		},
		// Backspace on a focused cell empties it; typing pre-fills the typed digit
		onBackspace: () => setValue(""),
		onTypeToEdit: (key) => setValue(key),
	});

	useEditingStart(isEditing, () => inputRef.current?.focus());

	const onBlur = React.useCallback(() => commit(), [commit]);

	const onChange = React.useCallback(
		(event: React.ChangeEvent<HTMLInputElement>) => {
			setValue(event.target.value);
		},
		[setValue]
	);

	return (
		<DataGridCellWrapper<TData> {...props} onKeyDown={onWrapperKeyDown}>
			{isEditing ? (
				<Input
					aria-label={getDataGridColumnLabel(props.cell.column)}
					className="h-auto w-full rounded-none border-none bg-transparent p-0 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
					max={numberCellOpts?.max}
					min={numberCellOpts?.min}
					onBlur={onBlur}
					onChange={onChange}
					ref={inputRef}
					step={numberCellOpts?.step}
					type="number"
					value={value}
				/>
			) : (
				<span data-slot="grid-cell-content">{value}</span>
			)}
		</DataGridCellWrapper>
	);
}
