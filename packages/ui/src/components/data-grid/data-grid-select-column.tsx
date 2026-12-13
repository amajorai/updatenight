"use client";

import type {
	CellContext,
	ColumnDef,
	HeaderContext,
} from "@tanstack/react-table";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { Label } from "@updatenight/ui/components/label";
import { cn } from "@updatenight/ui/lib/utils";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

type HitboxSize = "default" | "sm" | "lg";

interface DataGridSelectHitboxProps {
	children: React.ReactNode;
	debug?: boolean;
	htmlFor: string;
	size?: HitboxSize;
}

function DataGridSelectHitbox({
	htmlFor,
	children,
	size,
	debug,
}: DataGridSelectHitboxProps) {
	return (
		<div
			className={cn(
				"group relative -my-1.5 h-[calc(100%+0.75rem)] py-1.5",
				size === "default" && "-ms-3 -me-2 ps-3 pe-2",
				size === "sm" && "-ms-3 -me-1.5 ps-3 pe-1.5",
				size === "lg" && "-mx-3 px-3"
			)}
		>
			{children}
			<Label
				className={cn(
					"absolute inset-0 cursor-pointer font-normal",
					debug && "border border-red-500 border-dashed bg-red-500/20"
				)}
				htmlFor={htmlFor}
			/>
		</div>
	);
}

interface DataGridSelectCheckboxProps
	extends Omit<React.ComponentProps<typeof Checkbox>, "id"> {
	debug?: boolean;
	hitboxSize?: HitboxSize;
	rowNumber?: number;
}

function DataGridSelectCheckbox({
	rowNumber,
	hitboxSize,
	debug,
	checked,
	className,
	...props
}: DataGridSelectCheckboxProps) {
	const id = React.useId();

	if (rowNumber !== undefined) {
		return (
			<DataGridSelectHitbox debug={debug} htmlFor={id} size={hitboxSize}>
				<div
					aria-hidden="true"
					className={cn(
						"pointer-events-none absolute start-3 top-1.5 flex size-4 items-center justify-center text-muted-foreground text-xs tabular-nums transition-opacity group-hover:opacity-0",
						checked && "opacity-0"
					)}
				>
					{rowNumber}
				</div>
				<Checkbox
					checked={checked}
					className={cn(
						"relative transition-[shadow,border,opacity] hover:border-primary/40",
						"opacity-0 pointer-coarse:opacity-100 group-hover:opacity-100 data-[state=checked]:opacity-100",
						className
					)}
					id={id}
					{...props}
				/>
			</DataGridSelectHitbox>
		);
	}

	return (
		<DataGridSelectHitbox debug={debug} htmlFor={id} size={hitboxSize}>
			<Checkbox
				checked={checked}
				className={cn(
					"relative transition-[shadow,border] hover:border-primary/40",
					className
				)}
				id={id}
				{...props}
			/>
		</DataGridSelectHitbox>
	);
}

interface DataGridSelectHeaderProps<TData>
	extends Pick<HeaderContext<TData, unknown>, "table"> {
	debug?: boolean;
	hitboxSize?: HitboxSize;
	readOnly?: boolean;
}

function DataGridSelectHeader<TData>({
	table,
	hitboxSize,
	readOnly,
	debug,
}: DataGridSelectHeaderProps<TData>) {
	const onCheckedChange = React.useCallback(
		(value: boolean) => table.toggleAllPageRowsSelected(value),
		[table]
	);

	if (readOnly) {
		return (
			<div className="mt-1 flex items-center ps-1 text-muted-foreground text-sm">
				#
			</div>
		);
	}

	return (
		<DataGridSelectCheckbox
			aria-label="Select all"
			checked={table.getIsAllPageRowsSelected()}
			debug={debug}
			hitboxSize={hitboxSize}
			indeterminate={
				table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected()
			}
			onCheckedChange={onCheckedChange}
		/>
	);
}

interface DataGridSelectCellProps<TData>
	extends Pick<CellContext<TData, unknown>, "row" | "table"> {
	debug?: boolean;
	enableRowMarkers?: boolean;
	hitboxSize?: HitboxSize;
	readOnly?: boolean;
}

function DataGridSelectCell<TData>({
	row,
	table,
	hitboxSize,
	enableRowMarkers,
	readOnly,
	debug,
}: DataGridSelectCellProps<TData>) {
	const meta = table.options.meta;
	const rowNumber = enableRowMarkers
		? (meta?.getVisualRowIndex?.(row.id) ?? row.index + 1)
		: undefined;

	const onCheckedChange = React.useCallback(
		(value: boolean) => {
			if (meta?.onRowSelect) {
				meta.onRowSelect(row.id, value, false);
			} else {
				row.toggleSelected(value);
			}
		},
		[meta, row]
	);

	const onClick = React.useCallback(
		(event: { shiftKey: boolean; preventDefault: () => void }) => {
			if (event.shiftKey) {
				event.preventDefault();
				meta?.onRowSelect?.(row.id, !row.getIsSelected(), true);
			}
		},
		[meta, row]
	);

	if (readOnly) {
		return (
			<div className="flex items-center ps-1 text-muted-foreground text-xs tabular-nums">
				{rowNumber ?? row.index + 1}
			</div>
		);
	}

	return (
		<DataGridSelectCheckbox
			aria-label={rowNumber ? `Select row ${rowNumber}` : "Select row"}
			checked={row.getIsSelected()}
			debug={debug}
			hitboxSize={hitboxSize}
			onCheckedChange={onCheckedChange}
			onClick={onClick}
			rowNumber={rowNumber}
		/>
	);
}

interface GetDataGridSelectColumnOptions<TData>
	extends Omit<Partial<ColumnDef<TData>>, "id" | "header" | "cell"> {
	debug?: boolean;
	enableRowMarkers?: boolean;
	hitboxSize?: HitboxSize;
	readOnly?: boolean;
}

export function getDataGridSelectColumn<TData>({
	size = 40,
	hitboxSize = "default",
	enableHiding = false,
	enableResizing = false,
	enableSorting = false,
	enableRowMarkers = false,
	readOnly = false,
	debug = false,
	...props
}: GetDataGridSelectColumnOptions<TData> = {}): ColumnDef<TData> {
	return {
		id: "select",
		header: ({ table }) => (
			<DataGridSelectHeader
				debug={debug}
				hitboxSize={hitboxSize}
				readOnly={readOnly}
				table={table}
			/>
		),
		cell: ({ row, table }) => (
			<DataGridSelectCell
				debug={debug}
				enableRowMarkers={enableRowMarkers}
				hitboxSize={hitboxSize}
				readOnly={readOnly}
				row={row}
				table={table}
			/>
		),
		size,
		enableHiding,
		enableResizing,
		enableSorting,
		...props,
	};
}
