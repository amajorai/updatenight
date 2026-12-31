"use client";

import type {
	ColumnSort,
	Header,
	SortDirection,
	SortingState,
	Table,
} from "@tanstack/react-table";
import {
	DropDrawer,
	DropDrawerCheckboxItem,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerSeparator,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@updatenight/ui/components/tooltip";
import { getDataGridColumnLabel } from "@updatenight/ui/lib/data-grid/column-label";
import { getColumnVariant } from "@updatenight/ui/lib/data-grid/icons";
import { cn } from "@updatenight/ui/lib/utils";
import {
	ChevronDownIcon,
	ChevronUpIcon,
	EyeOffIcon,
	PinIcon,
	PinOffIcon,
	XIcon,
} from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

interface DataGridColumnHeaderProps<TData, TValue>
	extends React.ComponentProps<typeof DropDrawerTrigger> {
	header: Header<TData, TValue>;
	table: Table<TData>;
}

export function DataGridColumnHeader<TData, TValue>({
	header,
	table,
	className,
	onPointerDown,
	...props
}: DataGridColumnHeaderProps<TData, TValue>) {
	const column = header.column;
	const label = getDataGridColumnLabel(column);

	const isAnyColumnResizing =
		table.getState().columnSizingInfo.isResizingColumn;

	const cellVariant = column.columnDef.meta?.cell;
	const columnVariant = getColumnVariant(cellVariant?.variant);

	const pinnedPosition = column.getIsPinned();
	const isPinnedLeft = pinnedPosition === "left";
	const isPinnedRight = pinnedPosition === "right";

	const onSortingChange = React.useCallback(
		(direction: SortDirection) => {
			table.setSorting((prev: SortingState) => {
				const existingSortIndex = prev.findIndex(
					(sort) => sort.id === column.id
				);
				const newSort: ColumnSort = {
					id: column.id,
					desc: direction === "desc",
				};

				if (existingSortIndex >= 0) {
					const updated = [...prev];
					updated[existingSortIndex] = newSort;
					return updated;
				}
				return [...prev, newSort];
			});
		},
		[column.id, table]
	);

	const onSortRemove = React.useCallback(() => {
		table.setSorting((prev: SortingState) =>
			prev.filter((sort) => sort.id !== column.id)
		);
	}, [column.id, table]);

	const onLeftPin = React.useCallback(() => {
		column.pin("left");
	}, [column]);

	const onRightPin = React.useCallback(() => {
		column.pin("right");
	}, [column]);

	const onUnpin = React.useCallback(() => {
		column.pin(false);
	}, [column]);

	const onTriggerPointerDown = React.useCallback(
		// biome-ignore lint/suspicious/noExplicitAny: base-ui wraps PointerEvent with BaseUIEvent shape
		(event: any) => {
			onPointerDown?.(event);
			if (event.defaultPrevented) {
				return;
			}

			if (event.button !== 0) {
				return;
			}
			table.options.meta?.onColumnClick?.(column.id);
		},
		[table.options.meta, column.id, onPointerDown]
	);

	return (
		<>
			<DropDrawer modal={false}>
				<DropDrawerTrigger
					className={cn(
						"flex size-full items-center justify-between gap-2 p-2 text-sm hover:bg-accent/40 data-[state=open]:bg-accent/40 [&_svg]:size-4",
						isAnyColumnResizing && "pointer-events-none",
						className
					)}
					onPointerDown={onTriggerPointerDown}
					{...props}
				>
					<div className="flex min-w-0 flex-1 items-center gap-1.5">
						{columnVariant && (
							<Tooltip>
								<TooltipTrigger
									render={
										<columnVariant.icon className="size-3.5 shrink-0 text-muted-foreground" />
									}
								/>
								<TooltipContent side="top">
									<p>{columnVariant.label}</p>
								</TooltipContent>
							</Tooltip>
						)}
						<span className="truncate">{label}</span>
					</div>
					<ChevronDownIcon className="shrink-0 text-muted-foreground" />
				</DropDrawerTrigger>
				<DropDrawerContent align="start" className="w-60" sideOffset={0}>
					{column.getCanSort() && (
						<>
							<DropDrawerCheckboxItem
								checked={column.getIsSorted() === "asc"}
								className="relative ltr:pr-8 ltr:pl-2 rtl:pr-2 rtl:pl-8 [&>span:first-child]:ltr:right-2 [&>span:first-child]:ltr:left-auto [&>span:first-child]:rtl:right-auto [&>span:first-child]:rtl:left-2 [&_svg]:text-muted-foreground"
								onClick={() => onSortingChange("asc")}
							>
								<ChevronUpIcon />
								Sort asc
							</DropDrawerCheckboxItem>
							<DropDrawerCheckboxItem
								checked={column.getIsSorted() === "desc"}
								className="relative ltr:pr-8 ltr:pl-2 rtl:pr-2 rtl:pl-8 [&>span:first-child]:ltr:right-2 [&>span:first-child]:ltr:left-auto [&>span:first-child]:rtl:right-auto [&>span:first-child]:rtl:left-2 [&_svg]:text-muted-foreground"
								onClick={() => onSortingChange("desc")}
							>
								<ChevronDownIcon />
								Sort desc
							</DropDrawerCheckboxItem>
							{column.getIsSorted() && (
								<DropDrawerItem onClick={onSortRemove}>
									<XIcon />
									Remove sort
								</DropDrawerItem>
							)}
						</>
					)}
					{column.getCanPin() && (
						<>
							{column.getCanSort() && <DropDrawerSeparator />}

							{isPinnedLeft ? (
								<DropDrawerItem
									className="[&_svg]:text-muted-foreground"
									onClick={onUnpin}
								>
									<PinOffIcon />
									Unpin from left
								</DropDrawerItem>
							) : (
								<DropDrawerItem
									className="[&_svg]:text-muted-foreground"
									onClick={onLeftPin}
								>
									<PinIcon />
									Pin to left
								</DropDrawerItem>
							)}
							{isPinnedRight ? (
								<DropDrawerItem
									className="[&_svg]:text-muted-foreground"
									onClick={onUnpin}
								>
									<PinOffIcon />
									Unpin from right
								</DropDrawerItem>
							) : (
								<DropDrawerItem
									className="[&_svg]:text-muted-foreground"
									onClick={onRightPin}
								>
									<PinIcon />
									Pin to right
								</DropDrawerItem>
							)}
						</>
					)}
					{column.getCanHide() && (
						<>
							<DropDrawerSeparator />
							<DropDrawerItem
								className="[&_svg]:text-muted-foreground"
								onClick={() => column.toggleVisibility(false)}
							>
								<EyeOffIcon />
								Hide column
							</DropDrawerItem>
						</>
					)}
				</DropDrawerContent>
			</DropDrawer>
			{header.column.getCanResize() && (
				<DataGridColumnResizer header={header} label={label} table={table} />
			)}
		</>
	);
}

const DataGridColumnResizer = React.memo(
	DataGridColumnResizerImpl,
	(prev, next) => {
		const prevColumn = prev.header.column;
		const nextColumn = next.header.column;

		if (
			prevColumn.getIsResizing() !== nextColumn.getIsResizing() ||
			prevColumn.getSize() !== nextColumn.getSize()
		) {
			return false;
		}

		if (prev.label !== next.label) {
			return false;
		}

		return true;
	}
) as typeof DataGridColumnResizerImpl;

/** How far an arrow key moves the edge of a column, in px. */
const RESIZE_STEP = 16;

interface DataGridColumnResizerProps<TData, TValue>
	extends DataGridColumnHeaderProps<TData, TValue> {
	label: string;
}

function DataGridColumnResizerImpl<TData, TValue>({
	header,
	table,
	label,
}: DataGridColumnResizerProps<TData, TValue>) {
	const defaultColumnDef = table._getDefaultColumnDef();

	const onDoubleClick = React.useCallback(() => {
		header.column.resetSize();
	}, [header.column]);

	const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
			return;
		}
		event.preventDefault();
		const { column } = header;
		const { maxSize = Number.POSITIVE_INFINITY, minSize = 0 } = {
			...defaultColumnDef,
			...column.columnDef,
		};
		const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
		const wider = (event.key === "ArrowRight") !== rtl;
		const size = column.getSize() + (wider ? RESIZE_STEP : -RESIZE_STEP);
		table.setColumnSizing((sizes) => ({
			...sizes,
			[column.id]: Math.min(maxSize, Math.max(minSize, size)),
		}));
	};

	return (
		// biome-ignore lint/a11y/useSemanticElements: column resizer requires draggable div with mouse/touch handlers; <hr> does not support these events
		<div
			aria-label={`Resize ${label} column`}
			aria-orientation="vertical"
			aria-valuemax={defaultColumnDef.maxSize}
			aria-valuemin={defaultColumnDef.minSize}
			aria-valuenow={header.column.getSize()}
			className={cn(
				"absolute -end-px top-0 z-50 h-full w-0.5 cursor-ew-resize touch-none select-none bg-border transition-opacity after:absolute after:inset-y-0 after:start-1/2 after:h-full after:w-[18px] after:-translate-x-1/2 after:content-[''] hover:bg-primary focus:bg-primary focus:outline-none focus-visible:opacity-100",
				header.column.getIsResizing()
					? "bg-primary"
					: "opacity-0 hover:opacity-100"
			)}
			onDoubleClick={onDoubleClick}
			onKeyDown={onKeyDown}
			onMouseDown={header.getResizeHandler()}
			onTouchStart={header.getResizeHandler()}
			role="separator"
			tabIndex={0}
		/>
	);
}
