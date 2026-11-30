import { useDirection } from "@radix-ui/react-direction";
import type { Row, useReactTable } from "@tanstack/react-table";
import type { Virtualizer } from "@tanstack/react-virtual";
import * as React from "react";

import { useAsRef } from "@/hooks/use-as-ref";
import type { UseDataGridProps } from "@/hooks/use-data-grid";
import {
  type DataGridState,
  type DataGridStore,
  NON_NAVIGABLE_COLUMN_IDS,
  useStore,
} from "@/hooks/use-data-grid-store";
import { useLazyRef } from "@/hooks/use-lazy-ref";
import { getRowHeightValue, parseCellKey } from "@/lib/data-grid";
import type { RowHeightValue } from "@/types/data-grid";

interface UseDataGridStateParams<TData> {
  columns: UseDataGridProps<TData>["columns"];
  data: UseDataGridProps<TData>["data"];
  dirProp: UseDataGridProps<TData>["dir"];
  initialState: UseDataGridProps<TData>["initialState"];
  props: Omit<
    UseDataGridProps<TData>,
    "columns" | "data" | "dir" | "initialState" | "overscan" | "rowHeight"
  >;
  rowHeightProp: RowHeightValue;
}

function useDataGridState<TData>({
  columns,
  data,
  dirProp,
  initialState,
  props,
  rowHeightProp,
}: UseDataGridStateParams<TData>) {
  const dir = useDirection(dirProp);
  const dataGridRef = React.useRef<HTMLDivElement>(null);
  const tableRef = React.useRef<ReturnType<typeof useReactTable<TData>>>(null);
  const rowVirtualizerRef =
    React.useRef<Virtualizer<HTMLDivElement, Element>>(null);
  const headerRef = React.useRef<HTMLDivElement>(null);
  const rowMapRef = React.useRef<Map<number, HTMLDivElement>>(new Map());
  const cellMapRef = React.useRef<Map<string, HTMLDivElement>>(new Map());
  const footerRef = React.useRef<HTMLDivElement>(null);
  const focusGuardRef = React.useRef(false);

  const propsRef = useAsRef({
    ...props,
    data,
    columns,
    initialState,
  });

  const listenersRef = useLazyRef(() => new Set<() => void>());

  const stateRef = useLazyRef<DataGridState>(() => {
    return {
      sorting: initialState?.sorting ?? [],
      columnFilters: initialState?.columnFilters ?? [],
      rowHeight: rowHeightProp,
      rowSelection: initialState?.rowSelection ?? {},
      selectionState: {
        selectedCells: new Set(),
        selectionRange: null,
        isSelecting: false,
      },
      focusedCell: null,
      editingCell: null,
      cutCells: new Set(),
      contextMenu: {
        open: false,
        x: 0,
        y: 0,
      },
      searchQuery: "",
      searchMatches: [],
      matchIndex: -1,
      searchOpen: false,
      lastClickedRowId: null,
      pasteDialog: {
        open: false,
        rowsNeeded: 0,
        clipboardText: "",
      },
    };
  });

  const store = React.useMemo<DataGridStore>(() => {
    let isBatching = false;
    let pendingNotification = false;

    return {
      subscribe: (callback) => {
        listenersRef.current.add(callback);
        return () => listenersRef.current.delete(callback);
      },
      getState: () => stateRef.current,
      setState: (key, value) => {
        if (Object.is(stateRef.current[key], value)) return;
        stateRef.current[key] = value;

        if (isBatching) {
          pendingNotification = true;
        } else {
          if (!pendingNotification) {
            pendingNotification = true;
            queueMicrotask(() => {
              pendingNotification = false;
              store.notify();
            });
          }
        }
      },
      notify: () => {
        for (const listener of listenersRef.current) {
          listener();
        }
      },
      batch: (fn) => {
        if (isBatching) {
          fn();
          return;
        }

        isBatching = true;
        const wasPending = pendingNotification;
        pendingNotification = false;

        try {
          fn();
        } finally {
          isBatching = false;
          if (pendingNotification || wasPending) {
            pendingNotification = false;
            store.notify();
          }
        }
      },
    };
  }, [listenersRef, stateRef]);

  const focusedCell = useStore(store, (state) => state.focusedCell);
  const editingCell = useStore(store, (state) => state.editingCell);
  const selectionState = useStore(store, (state) => state.selectionState);
  const searchQuery = useStore(store, (state) => state.searchQuery);
  const searchMatches = useStore(store, (state) => state.searchMatches);
  const matchIndex = useStore(store, (state) => state.matchIndex);
  const searchOpen = useStore(store, (state) => state.searchOpen);
  const sorting = useStore(store, (state) => state.sorting);
  const columnFilters = useStore(store, (state) => state.columnFilters);
  const rowSelection = useStore(store, (state) => state.rowSelection);
  const rowHeight = useStore(store, (state) => state.rowHeight);
  const contextMenu = useStore(store, (state) => state.contextMenu);
  const pasteDialog = useStore(store, (state) => state.pasteDialog);

  const rowHeightValue = getRowHeightValue(rowHeight);

  const prevCellSelectionMapRef = useLazyRef(
    () => new Map<number, Set<string>>(),
  );

  // Memoize per-row selection sets to prevent unnecessary row re-renders
  // Each row gets a stable Set reference that only changes when its cells' selection changes
  const cellSelectionMap = React.useMemo(() => {
    const selectedCells = selectionState.selectedCells;

    if (selectedCells.size === 0) {
      prevCellSelectionMapRef.current.clear();
      return null;
    }

    const newRowCells = new Map<number, Set<string>>();
    for (const cellKey of selectedCells) {
      const { rowIndex } = parseCellKey(cellKey);
      let rowSet = newRowCells.get(rowIndex);
      if (!rowSet) {
        rowSet = new Set<string>();
        newRowCells.set(rowIndex, rowSet);
      }
      rowSet.add(cellKey);
    }

    const stableMap = new Map<number, Set<string>>();
    for (const [rowIndex, newSet] of newRowCells) {
      const prevSet = prevCellSelectionMapRef.current.get(rowIndex);
      if (
        prevSet &&
        prevSet.size === newSet.size &&
        [...newSet].every((key) => prevSet.has(key))
      ) {
        stableMap.set(rowIndex, prevSet);
      } else {
        stableMap.set(rowIndex, newSet);
      }
    }

    prevCellSelectionMapRef.current = stableMap;
    return stableMap;
  }, [selectionState.selectedCells, prevCellSelectionMapRef]);

  const visualRowIndexCacheRef = React.useRef<{
    rows: Row<TData>[] | null;
    map: Map<string, number>;
  } | null>(null);

  // Pre-compute visual row index map for O(1) lookups (used by select column)
  // Cache is invalidated when row model identity changes (sorting/filtering)
  const getVisualRowIndex = React.useCallback(
    (rowId: string): number | undefined => {
      const rows = tableRef.current?.getRowModel().rows;
      if (!rows) return undefined;

      if (visualRowIndexCacheRef.current?.rows !== rows) {
        const map = new Map<string, number>();
        for (const [i, row] of rows.entries()) {
          map.set(row.id, i + 1);
        }
        visualRowIndexCacheRef.current = { rows, map };
      }

      return visualRowIndexCacheRef.current.map.get(rowId);
    },
    [],
  );

  const columnIds = React.useMemo(() => {
    return columns
      .map((c) => {
        if (c.id) return c.id;
        if ("accessorKey" in c) return c.accessorKey as string;
        return undefined;
      })
      .filter((id): id is string => Boolean(id));
  }, [columns]);

  const navigableColumnIds = React.useMemo(() => {
    return columnIds.filter((c) => !NON_NAVIGABLE_COLUMN_IDS.has(c));
  }, [columnIds]);

  return {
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
  };
}

type UseDataGridStateResult<TData> = ReturnType<typeof useDataGridState<TData>>;

export { type UseDataGridStateResult, useDataGridState };
