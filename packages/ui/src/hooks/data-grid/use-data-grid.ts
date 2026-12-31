import type { TableOptions } from "@tanstack/react-table";
import { useDataGridCellEvents } from "@updatenight/ui/hooks/data-grid/use-data-grid-cell-events";
import { useDataGridCopy } from "@updatenight/ui/hooks/data-grid/use-data-grid-copy";
import { useDataGridEffects } from "@updatenight/ui/hooks/data-grid/use-data-grid-effects";
import { useDataGridKeyDown } from "@updatenight/ui/hooks/data-grid/use-data-grid-keydown";
import { useDataGridNavigation } from "@updatenight/ui/hooks/data-grid/use-data-grid-navigation";
import { useDataGridPaste } from "@updatenight/ui/hooks/data-grid/use-data-grid-paste";
import { useDataGridRowActions } from "@updatenight/ui/hooks/data-grid/use-data-grid-row-actions";
import { useDataGridSearch } from "@updatenight/ui/hooks/data-grid/use-data-grid-search";
import { useDataGridSelection } from "@updatenight/ui/hooks/data-grid/use-data-grid-selection";
import { useDataGridState } from "@updatenight/ui/hooks/data-grid/use-data-grid-state";
import { useDataGridTable } from "@updatenight/ui/hooks/data-grid/use-data-grid-table";
import {
	DEFAULT_ROW_HEIGHT,
	OVERSCAN,
} from "@updatenight/ui/lib/data-grid/constants";
import type {
	CellPosition,
	CellUpdate,
	Direction,
	FileCellData,
	RowHeightValue,
} from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: used extensively throughout the file
import * as React from "react";

interface UseDataGridProps<TData>
	extends Omit<TableOptions<TData>, "pageCount" | "getCoreRowModel"> {
	autoFocus?: boolean | Partial<CellPosition>;
	dir?: Direction;
	enableColumnSelection?: boolean;
	enablePaste?: boolean;
	enableSearch?: boolean;
	enableSingleCellSelection?: boolean;
	onDataChange?: (data: TData[]) => void;
	onFilesDelete?: (params: {
		fileIds: string[];
		rowIndex: number;
		columnId: string;
	}) => void | Promise<void>;
	onFilesUpload?: (params: {
		files: File[];
		rowIndex: number;
		columnId: string;
	}) => Promise<FileCellData[]>;
	onPaste?: (updates: CellUpdate[]) => void | Promise<void>;
	onRowAdd?: (
		event?: React.MouseEvent<HTMLDivElement>
	) => Partial<CellPosition> | Promise<Partial<CellPosition> | null> | null;
	onRowHeightChange?: (rowHeight: RowHeightValue) => void;
	onRowsAdd?: (count: number) => void | Promise<void>;
	/** Asks first; false when cancelled, then the rows stay selected. */
	onRowsDelete?: (rows: TData[], rowIndices: number[]) => Promise<boolean>;
	overscan?: number;
	/** On by itself when there is no `onDataChange`: an edit would be lost. */
	readOnly?: boolean;
	rowHeight?: RowHeightValue;
}

function useDataGrid<TData>({
	data,
	columns,
	rowHeight: rowHeightProp = DEFAULT_ROW_HEIGHT,
	overscan = OVERSCAN,
	dir: dirProp,
	initialState,
	...rest
}: UseDataGridProps<TData>) {
	const props = { ...rest, readOnly: rest.readOnly ?? !rest.onDataChange };
	const {
		cellMapRef,
		cellSelectionMap,
		columnFilters,
		columnIds,
		contextMenu,
		dataGridRef,
		dir,
		editingCell,
		focusGuardRef,
		focusedCell,
		footerRef,
		getRowCount,
		getVisualRowIndex,
		headerRef,
		matchIndex,
		navigableColumnIds,
		pasteDialog,
		propsRef,
		rowHeight,
		rowHeightValue,
		rowMapRef,
		rowSelection,
		rowVirtualizerRef,
		searchMatches,
		searchOpen,
		searchQuery,
		sorting,
		store,
		tableRef,
	} = useDataGridState<TData>({
		columns,
		data,
		dirProp,
		initialState,
		props,
		rowHeightProp,
	});
	const {
		getIsCellSelected,
		onDataUpdate,
		onSelectionClear,
		selectAll,
		selectColumn,
		selectRange,
	} = useDataGridSelection<TData>({
		columnIds,
		getRowCount,
		propsRef,
		store,
		tableRef,
	});
	const { onCellsCopy, onCellsCut, restoreFocus } = useDataGridCopy<TData>({
		propsRef,
		store,
		tableRef,
	});
	const { onCellsPaste } = useDataGridPaste<TData>({
		dataGridRef,
		getRowCount,
		navigableColumnIds,
		onDataUpdate,
		propsRef,
		restoreFocus,
		selectRange,
		store,
		tableRef,
	});
	const {
		extendSelection,
		focusCell,
		focusCellWrapper,
		navigateCell,
		onRowsDelete,
		releaseFocusGuard,
	} = useDataGridNavigation<TData>({
		cellMapRef,
		dataGridRef,
		dir,
		focusGuardRef,
		footerRef,
		getRowCount,
		headerRef,
		navigableColumnIds,
		propsRef,
		restoreFocus,
		rowHeight,
		rowMapRef,
		rowVirtualizerRef,
		selectRange,
		store,
		tableRef,
	});
	const {
		activeSearchMatch,
		getIsActiveSearchMatch,
		getIsSearchMatch,
		onCellEditingStart,
		onCellEditingStop,
		onNavigateToNextMatch,
		onNavigateToPrevMatch,
		onSearch,
		onSearchOpenChange,
		onSearchQueryChange,
		searchMatchesByRow,
	} = useDataGridSearch<TData>({
		columnIds,
		dataGridRef,
		focusCell,
		focusCellWrapper,
		getRowCount,
		matchIndex,
		navigateCell,
		propsRef,
		rowVirtualizerRef,
		searchMatches,
		store,
		tableRef,
	});
	const {
		blurCell,
		onCellClick,
		onCellContextMenu,
		onCellDoubleClick,
		onCellMouseDown,
		onCellMouseEnter,
		onCellMouseUp,
		onColumnClick,
		onColumnFiltersChange,
		onContextMenuOpenChange,
		onPasteDialogOpenChange,
		onRowHeightChange,
		onRowSelect,
		onRowSelectionChange,
		onSortingChange,
	} = useDataGridCellEvents<TData>({
		cellMapRef,
		columnIds,
		dataGridRef,
		dir,
		focusCell,
		onCellEditingStart,
		onSelectionClear,
		propsRef,
		selectColumn,
		selectRange,
		store,
		tableRef,
	});
	const { adjustLayout, columnSizeVars, rowVirtualizer, table, tableMeta } =
		useDataGridTable<TData>({
			cellMapRef,
			columnFilters,
			columns,
			data,
			dataGridRef,
			dir,
			getIsActiveSearchMatch,
			getIsCellSelected,
			getIsSearchMatch,
			getVisualRowIndex,
			onCellClick,
			onCellContextMenu,
			onCellDoubleClick,
			onCellEditingStart,
			onCellEditingStop,
			onCellMouseDown,
			onCellMouseEnter,
			onCellMouseUp,
			onCellsCopy,
			onCellsCut,
			onCellsPaste,
			onColumnClick,
			onColumnFiltersChange,
			onContextMenuOpenChange,
			onDataUpdate,
			onPasteDialogOpenChange,
			onRowHeightChange,
			onRowSelect,
			onRowSelectionChange,
			onRowsDelete,
			onSelectionClear,
			onSortingChange,
			overscan,
			propsRef,
			rowHeightValue,
			rowSelection,
			rowVirtualizerRef,
			sorting,
			store,
			tableRef,
		});
	const { onRowAdd, onScrollToRow } = useDataGridRowActions<TData>({
		cellMapRef,
		dataGridRef,
		focusGuardRef,
		footerRef,
		headerRef,
		onSelectionClear,
		propsRef,
		releaseFocusGuard,
		rowMapRef,
		rowVirtualizer,
		store,
	});
	const { onDataGridKeyDown } = useDataGridKeyDown<TData>({
		blurCell,
		dir,
		extendSelection,
		navigateCell,
		onCellsCopy,
		onCellsCut,
		onCellsPaste,
		onDataUpdate,
		onNavigateToNextMatch,
		onNavigateToPrevMatch,
		onRowsDelete,
		onScrollToRow,
		onSearchOpenChange,
		onSelectionClear,
		propsRef,
		selectAll,
		store,
		tableRef,
	});
	const { measureElement, searchState, virtualItems, virtualTotalSize } =
		useDataGridEffects<TData>({
			blurCell,
			cellMapRef,
			columns,
			data,
			dataGridRef,
			focusCell,
			focusGuardRef,
			matchIndex,
			navigableColumnIds,
			onDataGridKeyDown,
			onNavigateToNextMatch,
			onNavigateToPrevMatch,
			onSearch,
			onSearchOpenChange,
			onSearchQueryChange,
			onSelectionClear,
			propsRef,
			rowHeight,
			rowVirtualizer,
			searchMatches,
			searchOpen,
			searchQuery,
			store,
			table,
		});

	return React.useMemo(
		() => ({
			dataGridRef,
			headerRef,
			rowMapRef,
			footerRef,
			dir,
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
			onRowAdd: propsRef.current.onRowAdd ? onRowAdd : undefined,
			adjustLayout,
		}),
		[
			propsRef,
			dataGridRef,
			headerRef,
			rowMapRef,
			footerRef,
			dir,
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
			onRowAdd,
			adjustLayout,
		]
	);
}

export {
	//
	type UseDataGridProps,
	useDataGrid,
};
