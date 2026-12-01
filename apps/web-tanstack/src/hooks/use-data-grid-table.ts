import {
  type ColumnDef,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type TableMeta,
  type TableOptions,
  type TableState,
  useReactTable,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import * as React from "react";

import type { UseDataGridProps } from "@/hooks/use-data-grid";
import type { UseDataGridCellEventsResult } from "@/hooks/use-data-grid-cell-events";
import type { UseDataGridCopyResult } from "@/hooks/use-data-grid-copy";
import type { UseDataGridNavigationResult } from "@/hooks/use-data-grid-navigation";
import type { UseDataGridPasteResult } from "@/hooks/use-data-grid-paste";
import type { UseDataGridSearchResult } from "@/hooks/use-data-grid-search";
import type { UseDataGridSelectionResult } from "@/hooks/use-data-grid-selection";
import type { UseDataGridStateResult } from "@/hooks/use-data-grid-state";
import { MAX_COLUMN_SIZE, MIN_COLUMN_SIZE } from "@/hooks/use-data-grid-store";
import { getFilterFn } from "@/lib/data-grid-filters";

interface UseDataGridTableParams<TData> {
  cellMapRef: UseDataGridStateResult<TData>["cellMapRef"];
  columnFilters: UseDataGridStateResult<TData>["columnFilters"];
  columns: UseDataGridProps<TData>["columns"];
  data: UseDataGridProps<TData>["data"];
  dataGridRef: UseDataGridStateResult<TData>["dataGridRef"];
  dir: UseDataGridStateResult<TData>["dir"];
  getIsActiveSearchMatch: UseDataGridSearchResult<TData>["getIsActiveSearchMatch"];
  getIsCellSelected: UseDataGridSelectionResult<TData>["getIsCellSelected"];
  getIsSearchMatch: UseDataGridSearchResult<TData>["getIsSearchMatch"];
  getVisualRowIndex: UseDataGridStateResult<TData>["getVisualRowIndex"];
  onCellClick: UseDataGridCellEventsResult<TData>["onCellClick"];
  onCellContextMenu: UseDataGridCellEventsResult<TData>["onCellContextMenu"];
  onCellDoubleClick: UseDataGridCellEventsResult<TData>["onCellDoubleClick"];
  onCellEditingStart: UseDataGridSearchResult<TData>["onCellEditingStart"];
  onCellEditingStop: UseDataGridSearchResult<TData>["onCellEditingStop"];
  onCellMouseDown: UseDataGridCellEventsResult<TData>["onCellMouseDown"];
  onCellMouseEnter: UseDataGridCellEventsResult<TData>["onCellMouseEnter"];
  onCellMouseUp: UseDataGridCellEventsResult<TData>["onCellMouseUp"];
  onCellsCopy: UseDataGridCopyResult<TData>["onCellsCopy"];
  onCellsCut: UseDataGridCopyResult<TData>["onCellsCut"];
  onCellsPaste: UseDataGridPasteResult<TData>["onCellsPaste"];
  onColumnClick: UseDataGridCellEventsResult<TData>["onColumnClick"];
  onColumnFiltersChange: UseDataGridCellEventsResult<TData>["onColumnFiltersChange"];
  onContextMenuOpenChange: UseDataGridCellEventsResult<TData>["onContextMenuOpenChange"];
  onDataUpdate: UseDataGridSelectionResult<TData>["onDataUpdate"];
  onPasteDialogOpenChange: UseDataGridCellEventsResult<TData>["onPasteDialogOpenChange"];
  onRowHeightChange: UseDataGridCellEventsResult<TData>["onRowHeightChange"];
  onRowSelect: UseDataGridCellEventsResult<TData>["onRowSelect"];
  onRowSelectionChange: UseDataGridCellEventsResult<TData>["onRowSelectionChange"];
  onRowsDelete: UseDataGridNavigationResult<TData>["onRowsDelete"];
  onSelectionClear: UseDataGridSelectionResult<TData>["onSelectionClear"];
  onSortingChange: UseDataGridCellEventsResult<TData>["onSortingChange"];
  overscan: number;
  propsRef: UseDataGridStateResult<TData>["propsRef"];
  rowHeightValue: UseDataGridStateResult<TData>["rowHeightValue"];
  rowSelection: UseDataGridStateResult<TData>["rowSelection"];
  rowVirtualizerRef: UseDataGridStateResult<TData>["rowVirtualizerRef"];
  sorting: UseDataGridStateResult<TData>["sorting"];
  store: UseDataGridStateResult<TData>["store"];
  tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function useDataGridTable<TData>({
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
}: UseDataGridTableParams<TData>) {
  const defaultColumn: Partial<ColumnDef<TData>> = React.useMemo(
    () => ({
      // Note: cell is rendered directly in DataGridRow to bypass flexRender's
      // unstable cell.getContext() (see TanStack Table issue #4794)
      minSize: MIN_COLUMN_SIZE,
      maxSize: MAX_COLUMN_SIZE,
      filterFn: getFilterFn<TData>(),
    }),
    [],
  );

  const tableMeta = React.useMemo<TableMeta<TData>>(() => {
    return {
      ...propsRef.current.meta,
      dataGridRef,
      cellMapRef,
      get focusedCell() {
        return store.getState().focusedCell;
      },
      get editingCell() {
        return store.getState().editingCell;
      },
      get selectionState() {
        return store.getState().selectionState;
      },
      get searchOpen() {
        return store.getState().searchOpen;
      },
      get contextMenu() {
        return store.getState().contextMenu;
      },
      get pasteDialog() {
        return store.getState().pasteDialog;
      },
      get rowHeight() {
        return store.getState().rowHeight;
      },
      get readOnly() {
        return propsRef.current.readOnly;
      },
      getIsCellSelected,
      getIsSearchMatch,
      getIsActiveSearchMatch,
      getVisualRowIndex,
      onRowHeightChange,
      onRowSelect,
      onDataUpdate,
      onRowsDelete: propsRef.current.onRowsDelete ? onRowsDelete : undefined,
      onColumnClick,
      onCellClick,
      onCellDoubleClick,
      onCellMouseDown,
      onCellMouseEnter,
      onCellMouseUp,
      onCellContextMenu,
      onCellEditingStart,
      onCellEditingStop,
      onCellsCopy,
      onCellsCut,
      onCellsPaste,
      onSelectionClear,
      onFilesUpload: propsRef.current.onFilesUpload
        ? propsRef.current.onFilesUpload
        : undefined,
      onFilesDelete: propsRef.current.onFilesDelete
        ? propsRef.current.onFilesDelete
        : undefined,
      onContextMenuOpenChange,
      onPasteDialogOpenChange,
    };
  }, [
    propsRef,
    store,
    getIsCellSelected,
    getIsSearchMatch,
    getIsActiveSearchMatch,
    getVisualRowIndex,
    onRowHeightChange,
    onRowSelect,
    onDataUpdate,
    onRowsDelete,
    onColumnClick,
    onCellClick,
    onCellDoubleClick,
    onCellMouseDown,
    onCellMouseEnter,
    onCellMouseUp,
    onCellContextMenu,
    onCellEditingStart,
    onCellEditingStop,
    onCellsCopy,
    onCellsCut,
    onCellsPaste,
    onSelectionClear,
    onContextMenuOpenChange,
    onPasteDialogOpenChange,
  ]);

  const getMemoizedCoreRowModel = React.useMemo(() => getCoreRowModel(), []);
  const getMemoizedFilteredRowModel = React.useMemo(
    () => getFilteredRowModel(),
    [],
  );
  const getMemoizedSortedRowModel = React.useMemo(
    () => getSortedRowModel(),
    [],
  );

  // Memoize state object to reduce shallow equality checks
  const tableState = React.useMemo<Partial<TableState>>(
    () => ({
      ...propsRef.current.state,
      sorting,
      columnFilters,
      rowSelection,
    }),
    [propsRef, sorting, columnFilters, rowSelection],
  );

  const tableOptions = React.useMemo<TableOptions<TData>>(() => {
    return {
      ...propsRef.current,
      data,
      columns,
      defaultColumn,
      initialState: propsRef.current.initialState,
      state: tableState,
      onRowSelectionChange,
      onSortingChange,
      onColumnFiltersChange,
      columnResizeMode: "onChange",
      columnResizeDirection: dir,
      getCoreRowModel: getMemoizedCoreRowModel,
      getFilteredRowModel: getMemoizedFilteredRowModel,
      getSortedRowModel: getMemoizedSortedRowModel,
      meta: tableMeta,
    };
  }, [
    propsRef,
    data,
    columns,
    defaultColumn,
    tableState,
    dir,
    onRowSelectionChange,
    onSortingChange,
    onColumnFiltersChange,
    getMemoizedCoreRowModel,
    getMemoizedFilteredRowModel,
    getMemoizedSortedRowModel,
    tableMeta,
  ]);

  const table = useReactTable(tableOptions);

  if (!tableRef.current) {
    tableRef.current = table;
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: columnSizingInfo and columnSizing are used for calculating the column size vars
  const columnSizeVars = React.useMemo(() => {
    const headers = table.getFlatHeaders();
    const colSizes: { [key: string]: number } = {};
    for (const header of headers) {
      colSizes[`--header-${header.id}-size`] = header.getSize();
      colSizes[`--col-${header.column.id}-size`] = header.column.getSize();
    }
    return colSizes;
  }, [table.getState().columnSizingInfo, table.getState().columnSizing]);

  const isFirefox = React.useSyncExternalStore(
    React.useCallback(() => () => {}, []),
    React.useCallback(() => {
      if (typeof window === "undefined" || typeof navigator === "undefined") {
        return false;
      }
      return navigator.userAgent.indexOf("Firefox") !== -1;
    }, []),
    React.useCallback(() => false, []),
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: columnPinning is used for calculating the adjustLayout
  const adjustLayout = React.useMemo(() => {
    const columnPinning = table.getState().columnPinning;
    return (
      isFirefox &&
      ((columnPinning.left?.length ?? 0) > 0 ||
        (columnPinning.right?.length ?? 0) > 0)
    );
  }, [isFirefox, table.getState().columnPinning]);

  const rowVirtualizer = useVirtualizer({
    count: table.getRowModel().rows.length,
    getScrollElement: () => dataGridRef.current,
    estimateSize: () => rowHeightValue,
    overscan,
    measureElement: !isFirefox
      ? (element) => element?.getBoundingClientRect().height
      : undefined,
  });

  if (!rowVirtualizerRef.current) {
    rowVirtualizerRef.current = rowVirtualizer;
  }

  return {
    adjustLayout,
    columnSizeVars,
    rowVirtualizer,
    table,
    tableMeta,
  };
}

type UseDataGridTableResult<TData> = ReturnType<typeof useDataGridTable<TData>>;

export { type UseDataGridTableResult, useDataGridTable };
