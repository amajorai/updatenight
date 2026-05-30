"use client";

import { cn } from "@updatenight/ui/lib/utils";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";
import { DataGridColumnHeader } from "@/src/components/data-grid/data-grid-column-header";
import { DataGridContextMenu } from "@/src/components/data-grid/data-grid-context-menu";
import { DataGridPasteDialog } from "@/src/components/data-grid/data-grid-paste-dialog";
import { DataGridRow } from "@/src/components/data-grid/data-grid-row";
import { DataGridSearch } from "@/src/components/data-grid/data-grid-search";
import type { useDataGrid } from "@/src/hooks/use-data-grid";
import {
	flexRender,
	getColumnBorderVisibility,
	getColumnPinningStyle,
} from "@/src/lib/data-grid";
import type { Direction } from "@/types/data-grid";

const EMPTY_CELL_SELECTION_SET = new Set<string>();

interface DataGridProps<TData>
	extends Omit<ReturnType<typeof useDataGrid<TData>>, "dir">,
		Omit<React.ComponentProps<"div">, "contextMenu"> {
	contextMenuExtraItems?: (rowIndex: number | null) => React.ReactNode;
	dir?: Direction;
	fill?: boolean;
	height?: number;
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

	const onDataGridContextMenu = React.useCallback(
		(event: React.MouseEvent<HTMLDivElement>) => {
			event.preventDefault();
		},
		[]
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
				aria-label="Data grid"
				aria-rowcount={rows.length}
				className={cn(
					"relative grid select-none overflow-auto rounded-md border focus:outline-none",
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
					className="sticky top-0 z-10 grid border-b bg-background"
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
			</div>
		</div>
	);
}
