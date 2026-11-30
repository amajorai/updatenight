import type { TableOptions } from "@tanstack/react-table";
import * as React from "react";

import { useDataGridCellEvents } from "@/hooks/use-data-grid-cell-events";
import { useDataGridCopy } from "@/hooks/use-data-grid-copy";
import { useDataGridEffects } from "@/hooks/use-data-grid-effects";
import { useDataGridKeyDown } from "@/hooks/use-data-grid-keydown";
import { useDataGridNavigation } from "@/hooks/use-data-grid-navigation";
import { useDataGridPaste } from "@/hooks/use-data-grid-paste";
import { useDataGridRowActions } from "@/hooks/use-data-grid-row-actions";
import { useDataGridSearch } from "@/hooks/use-data-grid-search";
import { useDataGridSelection } from "@/hooks/use-data-grid-selection";
import { useDataGridState } from "@/hooks/use-data-grid-state";
import { DEFAULT_ROW_HEIGHT, OVERSCAN } from "@/hooks/use-data-grid-store";
import { useDataGridTable } from "@/hooks/use-data-grid-table";
import type {
  CellPosition,
  CellUpdate,
  Direction,
  FileCellData,
  RowHeightValue,
} from "@/types/data-grid";

interface UseDataGridProps<TData>
  extends Omit<TableOptions<TData>, "pageCount" | "getCoreRowModel"> {
  onDataChange?: (data: TData[]) => void;
  onRowAdd?: (
    event?: React.MouseEvent<HTMLDivElement>,
  ) => Partial<CellPosition> | Promise<Partial<CellPosition> | null> | null;
  onRowsAdd?: (count: number) => void | Promise<void>;
  onRowsDelete?: (rows: TData[], rowIndices: number[]) => void | Promise<void>;
  onPaste?: (updates: Array<CellUpdate>) => void | Promise<void>;
  onFilesUpload?: (params: {
    files: File[];
    rowIndex: number;
    columnId: string;
  }) => Promise<FileCellData[]>;
  onFilesDelete?: (params: {
    fileIds: string[];
    rowIndex: number;
    columnId: string;
  }) => void | Promise<void>;
  rowHeight?: RowHeightValue;
  onRowHeightChange?: (rowHeight: RowHeightValue) => void;
  overscan?: number;
  dir?: Direction;
  autoFocus?: boolean | Partial<CellPosition>;
  enableSingleCellSelection?: boolean;
  enableColumnSelection?: boolean;
  enableSearch?: boolean;
  enablePaste?: boolean;
  readOnly?: boolean;
}

function useDataGrid<TData>({
  data,
  columns,
  rowHeight: rowHeightProp = DEFAULT_ROW_HEIGHT,
  overscan = OVERSCAN,
  dir: dirProp,
  initialState,
  ...props
}: UseDataGridProps<TData>) {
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
    propsRef,
    store,
    tableRef,
  });
  const {
    onCellsCopy,
    onCellsCut,
    restoreFocus,
  } = useDataGridCopy<TData>({
    propsRef,
    store,
    tableRef,
  });
  const {
    onCellsPaste,
  } = useDataGridPaste<TData>({
    dataGridRef,
    navigableColumnIds,
    onDataUpdate,
    propsRef,
    restoreFocus,
    selectRange,
    store,
    tableRef,
  });
  const {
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
    headerRef,
    navigableColumnIds,
    propsRef,
    rowHeight,
    rowMapRef,
    rowVirtualizerRef,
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
  const {
    adjustLayout,
    columnSizeVars,
    rowVirtualizer,
    table,
    tableMeta,
  } = useDataGridTable<TData>({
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
  const {
    onRowAdd,
    onScrollToRow,
  } = useDataGridRowActions<TData>({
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
  const {
    onDataGridKeyDown,
  } = useDataGridKeyDown<TData>({
    blurCell,
    cellMapRef,
    dataGridRef,
    dir,
    footerRef,
    headerRef,
    navigableColumnIds,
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
    restoreFocus,
    rowMapRef,
    rowVirtualizerRef,
    selectAll,
    selectRange,
    store,
    tableRef,
  });
  const {
    measureElement,
    searchState,
    virtualItems,
    virtualTotalSize,
  } = useDataGridEffects<TData>({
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
    ],
  );
}

export {
  useDataGrid,
  //
  type UseDataGridProps,
};
