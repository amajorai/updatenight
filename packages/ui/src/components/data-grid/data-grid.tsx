"use client";

import { DataGridColumnHeader } from "@updatenight/ui/components/data-grid/data-grid-column-header";
import { DataGridContextMenu } from "@updatenight/ui/components/data-grid/data-grid-context-menu";
import { DataGridPasteDialog } from "@updatenight/ui/components/data-grid/data-grid-paste-dialog";
import { DataGridRow } from "@updatenight/ui/components/data-grid/data-grid-row";
import { DataGridSearch } from "@updatenight/ui/components/data-grid/data-grid-search";
import type { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import { useAsRef } from "@updatenight/ui/hooks/use-as-ref";
import {
	getColumnBorderVisibility,
	getColumnPinningStyle,
} from "@updatenight/ui/lib/data-grid/layout";
import { flexRender } from "@updatenight/ui/lib/data-grid/render";
import type { Direction } from "@updatenight/ui/lib/data-grid/types";
import { cn } from "@updatenight/ui/lib/utils";
import { Plus } from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

const EMPTY_CELL_SELECTION_SET = new Set<string>();

interface DataGridProps<TData>
	extends Omit<ReturnType<typeof useDataGrid<TData>>, "dir">,
		Omit<React.ComponentProps<"div">, "contextMenu"> {
	contextMenuExtraItems?: (rowIndex: number | null) => React.ReactNode;
	dir?: Direction;
	fill?: boolean;
	height?: number;
	/** The name of the table for screen readers, such as "News". */
	label?: string;
	stretchColumns?: boolean;
}

export function DataGrid<TData>({
	dataGridRef,
	headerRef,
	rowMapRef,
	footerRef,
	dir = "ltr",
	table,
	tableMeta,
	virtualTotalSize,
	virtualItems,
	measureElement,
	columns,
	columnSizeVars,
	searchState,
	searchMatchesByRow,
	activeSearchMatch,
	cellSelectionMap,
	focusedCell,
	editingCell,
	rowHeight,
	contextMenu,
	pasteDialog,
	onRowAdd: onRowAddProp,
	height = 600,
	fill = false,
	label = "Data grid",
	stretchColumns = false,
	adjustLayout = false,
	contextMenuExtraItems,
	className,
	...props
}: DataGridProps<TData>) {
	const rows = table.getRowModel().rows;
	const readOnly = tableMeta?.readOnly ?? false;
	const columnVisibility = table.getState().columnVisibility;
	const columnPinning = table.getState().columnPinning;

	const onRowAddRef = useAsRef(onRowAddProp);

	const onRowAdd = React.useCallback(
		(event: React.MouseEvent<HTMLDivElement>) => {
			onRowAddRef.current?.(event);
		},
		[onRowAddRef]
	);

	const onDataGridContextMenu = React.useCallback(
		(event: React.MouseEvent<HTMLDivElement>) => {
			event.preventDefault();
		},
		[]
	);

	const onFooterCellKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (!onRowAddRef.current) {
				return;
			}

			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				onRowAddRef.current();
			}
		},
		[onRowAddRef]
	);

	return (
		<div
			data-slot="grid-wrapper"
			dir={dir}
			{...props}
			className={cn(
				"relative flex w-full flex-col",
				fill && "min-h-0 flex-1",
				className
			)}
		>
			{searchState && <DataGridSearch {...searchState} />}
			<DataGridContextMenu
				columns={columns}
				contextMenu={contextMenu}
				extraItems={contextMenuExtraItems}
				tableMeta={tableMeta}
			/>
			<DataGridPasteDialog pasteDialog={pasteDialog} tableMeta={tableMeta} />
			{/* biome-ignore lint/a11y/useSemanticElements: virtualized data grid uses div with role="grid"; no native <table> supports CSS grid virtualization */}
			<div
				aria-colcount={columns.length}
				aria-label={label}
				aria-rowcount={rows.length + (onRowAddProp ? 1 : 0)}
				className={cn(
					"relative grid select-none overflow-auto rounded-xl focus-visible:outline-2 focus-visible:outline-ring [&_[data-slot=grid-cell]]:border-transparent [&_[data-slot=grid-header-cell]]:border-transparent",
					fill && "min-h-0 flex-1 content-start"
				)}
				data-slot="grid"
				onContextMenu={onDataGridContextMenu}
				ref={dataGridRef}
				role="grid"
				style={{
					...columnSizeVars,
					...(fill ? {} : { maxHeight: `${height}px` }),
				}}
				tabIndex={0}
			>
				{/* biome-ignore lint/a11y/useSemanticElements: virtualized grid header uses div with role="rowgroup"; <thead> incompatible with CSS grid layout */}
				<div
					className="sticky top-0 z-10 grid rounded-xl bg-[color-mix(in_oklch,var(--foreground)_5%,var(--background))]"
					data-slot="grid-header"
					ref={headerRef}
					role="rowgroup"
				>
					{table.getHeaderGroups().map((headerGroup, rowIndex) => (
						// biome-ignore lint/a11y/useSemanticElements: virtualized grid header row uses div with role="row"; <tr> incompatible with CSS grid layout
						<div
							aria-rowindex={rowIndex + 1}
							className="flex w-full"
							data-slot="grid-header-row"
							key={headerGroup.id}
							role="row"
							tabIndex={-1}
						>
							{headerGroup.headers.map((header, colIndex) => {
								const sorting = table.getState().sorting;
								const currentSort = sorting.find(
									(sort) => sort.id === header.column.id
								);
								const isSortable = header.column.getCanSort();

								const nextHeader = headerGroup.headers[colIndex + 1];
								const isLastColumn =
									colIndex === headerGroup.headers.length - 1;

								const { showEndBorder, showStartBorder } =
									getColumnBorderVisibility({
										column: header.column,
										nextColumn: nextHeader?.column,
										isLastColumn,
									});

								let ariaSort: "ascending" | "descending" | "none" | undefined;
								if (currentSort?.desc === false) {
									ariaSort = "ascending";
								} else if (currentSort?.desc === true) {
									ariaSort = "descending";
								} else if (isSortable) {
									ariaSort = "none";
								}

								return (
									// biome-ignore lint/a11y/useSemanticElements: virtualized grid column header uses div with role="columnheader"; <th> incompatible with CSS grid layout
									<div
										aria-colindex={colIndex + 1}
										aria-sort={ariaSort}
										className={cn("relative", {
											grow: stretchColumns && header.column.id !== "select",
											"border-e":
												showEndBorder && header.column.id !== "select",
											"border-s":
												showStartBorder && header.column.id !== "select",
										})}
										data-slot="grid-header-cell"
										key={header.id}
										role="columnheader"
										style={{
											...getColumnPinningStyle({ column: header.column, dir }),
											width: `calc(var(--header-${header.id}-size) * 1px)`,
										}}
										tabIndex={-1}
									>
										{/* biome-ignore lint/style/noNestedTernary: header render has three states: placeholder, function, default */}
										{header.isPlaceholder ? null : typeof header.column
												.columnDef.header === "function" ? (
											<div className="size-full px-3 py-1.5">
												{flexRender(
													header.column.columnDef.header,
													header.getContext()
												)}
											</div>
										) : (
											<DataGridColumnHeader header={header} table={table} />
										)}
									</div>
								);
							})}
						</div>
					))}
				</div>
				{/* biome-ignore lint/a11y/useSemanticElements: virtualized grid body uses div with role="rowgroup"; <tbody> incompatible with CSS grid layout */}
				<div
					className="relative grid"
					data-slot="grid-body"
					role="rowgroup"
					style={{
						height: `${virtualTotalSize}px`,
						contain: adjustLayout ? "layout paint" : "strict",
					}}
				>
					{virtualItems.map((virtualItem) => {
						const row = rows[virtualItem.index];
						if (!row) {
							return null;
						}

						const cellSelectionKeys =
							cellSelectionMap?.get(virtualItem.index) ??
							EMPTY_CELL_SELECTION_SET;

						const searchMatchColumns =
							searchMatchesByRow?.get(virtualItem.index) ?? null;
						const isActiveSearchRow =
							activeSearchMatch?.rowIndex === virtualItem.index;

						return (
							<DataGridRow
								activeSearchMatch={isActiveSearchRow ? activeSearchMatch : null}
								adjustLayout={adjustLayout}
								cellSelectionKeys={cellSelectionKeys}
								columnPinning={columnPinning}
								columnVisibility={columnVisibility}
								dir={dir}
								editingCell={editingCell}
								focusedCell={focusedCell}
								key={row.id}
								measureElement={measureElement}
								readOnly={readOnly}
								row={row}
								rowHeight={rowHeight}
								rowMapRef={rowMapRef}
								searchMatchColumns={searchMatchColumns}
								stretchColumns={stretchColumns}
								tableMeta={tableMeta}
								virtualItem={virtualItem}
							/>
						);
					})}
				</div>
				{!readOnly && onRowAddProp && (
					// biome-ignore lint/a11y/useSemanticElements: virtualized grid footer uses div with role="rowgroup"; <tfoot> incompatible with CSS grid layout
					<div
						className="sticky bottom-0 z-10 grid border-t bg-background"
						data-slot="grid-footer"
						ref={footerRef}
						role="rowgroup"
					>
						{/* biome-ignore lint/a11y/useSemanticElements: virtualized grid add row uses div with role="row"; <tr> incompatible with CSS grid layout */}
						<div
							aria-rowindex={rows.length + 2}
							className="flex w-full"
							data-slot="grid-add-row"
							role="row"
							tabIndex={-1}
						>
							{/* biome-ignore lint/a11y/useSemanticElements: the add row button is a grid cell so it keeps the grid's ARIA structure */}
							<div
								className="relative flex h-9 grow items-center bg-muted/30 transition-colors hover:bg-muted/50 focus:bg-muted/50 focus:outline-none"
								onClick={onRowAdd}
								onKeyDown={onFooterCellKeyDown}
								role="gridcell"
								style={{
									width: table.getTotalSize(),
									minWidth: table.getTotalSize(),
								}}
								tabIndex={0}
							>
								<div className="sticky start-0 flex items-center gap-2 px-3 text-muted-foreground">
									<Plus className="size-3.5" />
									<span className="text-sm">Add row</span>
								</div>
							</div>
						</div>
					</div>
				)}
			</div>
			{/* Where Tab goes on from when it leaves the last cell of a row. */}
			<span className="outline-none" data-slot="grid-end" tabIndex={-1} />
		</div>
	);
}
