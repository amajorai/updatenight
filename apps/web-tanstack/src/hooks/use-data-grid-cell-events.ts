import type {
  ColumnFiltersState,
  RowSelectionState,
  SortingState,
  Updater,
} from "@tanstack/react-table";
import * as React from "react";

import type { UseDataGridNavigationResult } from "@/hooks/use-data-grid-navigation";
import type { UseDataGridSearchResult } from "@/hooks/use-data-grid-search";
import type { UseDataGridSelectionResult } from "@/hooks/use-data-grid-selection";
import type { UseDataGridStateResult } from "@/hooks/use-data-grid-state";
import { VIEWPORT_OFFSET } from "@/hooks/use-data-grid-store";
import { getCellKey, scrollCellIntoView } from "@/lib/data-grid";
import type { RowHeightValue } from "@/types/data-grid";

interface UseDataGridCellEventsParams<TData> {
  cellMapRef: UseDataGridStateResult<TData>["cellMapRef"];
  columnIds: UseDataGridStateResult<TData>["columnIds"];
  dataGridRef: UseDataGridStateResult<TData>["dataGridRef"];
  dir: UseDataGridStateResult<TData>["dir"];
  focusCell: UseDataGridNavigationResult<TData>["focusCell"];
  onCellEditingStart: UseDataGridSearchResult<TData>["onCellEditingStart"];
  onSelectionClear: UseDataGridSelectionResult<TData>["onSelectionClear"];
  propsRef: UseDataGridStateResult<TData>["propsRef"];
  selectColumn: UseDataGridSelectionResult<TData>["selectColumn"];
  selectRange: UseDataGridSelectionResult<TData>["selectRange"];
  store: UseDataGridStateResult<TData>["store"];
  tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function useDataGridCellEvents<TData>({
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
}: UseDataGridCellEventsParams<TData>) {
  const blurCell = React.useCallback(() => {
    const currentState = store.getState();
    if (
      currentState.editingCell &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }

    store.batch(() => {
      store.setState("focusedCell", null);
      store.setState("editingCell", null);
    });
  }, [store]);

  const onCellClick = React.useCallback(
    (rowIndex: number, columnId: string, event?: React.MouseEvent) => {
      if (event?.button === 2) {
        return;
      }

      const currentState = store.getState();
      const currentFocused = currentState.focusedCell;

      function scrollToCell() {
        requestAnimationFrame(() => {
          const container = dataGridRef.current;
          const cellKey = getCellKey(rowIndex, columnId);
          const targetCell = cellMapRef.current.get(cellKey);

          if (container && targetCell) {
            scrollCellIntoView({
              container,
              targetCell,
              tableRef,
              viewportOffset: VIEWPORT_OFFSET,
              isRtl: dir === "rtl",
            });
          }
        });
      }

      if (event) {
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault();
          const cellKey = getCellKey(rowIndex, columnId);
          const newSelectedCells = new Set(
            currentState.selectionState.selectedCells,
          );

          if (newSelectedCells.has(cellKey)) {
            newSelectedCells.delete(cellKey);
          } else {
            newSelectedCells.add(cellKey);
          }

          store.setState("selectionState", {
            selectedCells: newSelectedCells,
            selectionRange: null,
            isSelecting: false,
          });
          focusCell(rowIndex, columnId);
          scrollToCell();
          return;
        }

        if (event.shiftKey && currentState.focusedCell) {
          event.preventDefault();
          selectRange(currentState.focusedCell, { rowIndex, columnId });
          scrollToCell();
          return;
        }
      }

      const hasSelectedCells =
        currentState.selectionState.selectedCells.size > 0;
      const hasSelectedRows = Object.keys(currentState.rowSelection).length > 0;

      if (hasSelectedCells && !currentState.selectionState.isSelecting) {
        const cellKey = getCellKey(rowIndex, columnId);
        const isClickingSelectedCell =
          currentState.selectionState.selectedCells.has(cellKey);

        if (!isClickingSelectedCell) {
          onSelectionClear();
        } else {
          focusCell(rowIndex, columnId);
          scrollToCell();
          return;
        }
      } else if (hasSelectedRows && columnId !== "select") {
        onSelectionClear();
      }

      if (
        currentFocused?.rowIndex === rowIndex &&
        currentFocused?.columnId === columnId
      ) {
        onCellEditingStart(rowIndex, columnId);
      } else {
        focusCell(rowIndex, columnId);
        scrollToCell();
      }
    },
    [store, focusCell, onCellEditingStart, selectRange, onSelectionClear, dir],
  );

  const onCellDoubleClick = React.useCallback(
    (rowIndex: number, columnId: string, event?: React.MouseEvent) => {
      if (event?.defaultPrevented) return;

      onCellEditingStart(rowIndex, columnId);
    },
    [onCellEditingStart],
  );

  const onCellMouseDown = React.useCallback(
    (rowIndex: number, columnId: string, event: React.MouseEvent) => {
      if (event.button === 2) {
        return;
      }

      event.preventDefault();

      if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
        const cellKey = getCellKey(rowIndex, columnId);
        store.batch(() => {
          store.setState("selectionState", {
            selectedCells: propsRef.current.enableSingleCellSelection
              ? new Set([cellKey])
              : new Set(),
            selectionRange: {
              start: { rowIndex, columnId },
              end: { rowIndex, columnId },
            },
            isSelecting: true,
          });
          store.setState("rowSelection", {});
        });
      }
    },
    [store, propsRef],
  );

  const onCellMouseEnter = React.useCallback(
    (rowIndex: number, columnId: string) => {
      const currentState = store.getState();
      if (
        currentState.selectionState.isSelecting &&
        currentState.selectionState.selectionRange
      ) {
        const start = currentState.selectionState.selectionRange.start;
        const end = { rowIndex, columnId };

        if (
          currentState.focusedCell?.rowIndex !== start.rowIndex ||
          currentState.focusedCell?.columnId !== start.columnId
        ) {
          focusCell(start.rowIndex, start.columnId);
        }

        selectRange(start, end, true);
      }
    },
    [store, selectRange, focusCell],
  );

  const onCellMouseUp = React.useCallback(() => {
    const currentState = store.getState();
    store.setState("selectionState", {
      ...currentState.selectionState,
      isSelecting: false,
    });
  }, [store]);

  const onCellContextMenu = React.useCallback(
    (rowIndex: number, columnId: string, event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();

      const currentState = store.getState();
      const cellKey = getCellKey(rowIndex, columnId);
      const isTargetCellSelected =
        currentState.selectionState.selectedCells.has(cellKey);

      if (!isTargetCellSelected) {
        store.batch(() => {
          store.setState("selectionState", {
            selectedCells: new Set([cellKey]),
            selectionRange: {
              start: { rowIndex, columnId },
              end: { rowIndex, columnId },
            },
            isSelecting: false,
          });
          store.setState("focusedCell", { rowIndex, columnId });
        });
      }

      store.setState("contextMenu", {
        open: true,
        x: event.clientX,
        y: event.clientY,
      });
    },
    [store],
  );

  const onContextMenuOpenChange = React.useCallback(
    (open: boolean) => {
      if (!open) {
        const currentMenu = store.getState().contextMenu;
        store.setState("contextMenu", {
          open: false,
          x: currentMenu.x,
          y: currentMenu.y,
        });
      }
    },
    [store],
  );

  const onSortingChange = React.useCallback(
    (updater: Updater<SortingState>) => {
      const currentState = store.getState();
      const newSorting =
        typeof updater === "function" ? updater(currentState.sorting) : updater;
      store.setState("sorting", newSorting);

      propsRef.current.onSortingChange?.(newSorting);
    },
    [store, propsRef],
  );

  const onColumnFiltersChange = React.useCallback(
    (updater: Updater<ColumnFiltersState>) => {
      const currentState = store.getState();
      const newColumnFilters =
        typeof updater === "function"
          ? updater(currentState.columnFilters)
          : updater;
      store.setState("columnFilters", newColumnFilters);

      propsRef.current.onColumnFiltersChange?.(newColumnFilters);
    },
    [store, propsRef],
  );

  const onRowSelectionChange = React.useCallback(
    (updater: Updater<RowSelectionState>) => {
      const currentState = store.getState();
      const newRowSelection =
        typeof updater === "function"
          ? updater(currentState.rowSelection)
          : updater;

      const selectedRows = Object.keys(newRowSelection).filter(
        (key) => newRowSelection[key],
      );

      const selectedCells = new Set<string>();
      const rows = tableRef.current?.getRowModel().rows ?? [];

      for (const rowId of selectedRows) {
        const rowIndex = rows.findIndex((r) => r.id === rowId);
        if (rowIndex === -1) continue;

        for (const columnId of columnIds) {
          selectedCells.add(getCellKey(rowIndex, columnId));
        }
      }

      store.batch(() => {
        store.setState("rowSelection", newRowSelection);
        store.setState("selectionState", {
          selectedCells,
          selectionRange: null,
          isSelecting: false,
        });
        store.setState("focusedCell", null);
        store.setState("editingCell", null);
      });

      propsRef.current.onRowSelectionChange?.(updater);
    },
    [store, columnIds, propsRef],
  );

  const onRowSelect = React.useCallback(
    (rowId: string, selected: boolean, shiftKey: boolean) => {
      const currentState = store.getState();
      const rows = tableRef.current?.getRowModel().rows ?? [];
      const currentRowIndex = rows.findIndex((r) => r.id === rowId);
      if (currentRowIndex === -1) return;

      if (shiftKey && currentState.lastClickedRowId !== null) {
        const lastClickedRowIndex = rows.findIndex(
          (r) => r.id === currentState.lastClickedRowId,
        );
        if (lastClickedRowIndex === -1) {
          onRowSelectionChange({
            ...currentState.rowSelection,
            [rowId]: selected,
          });
        } else {
          const startIndex = Math.min(lastClickedRowIndex, currentRowIndex);
          const endIndex = Math.max(lastClickedRowIndex, currentRowIndex);

          const newRowSelection: RowSelectionState = {
            ...currentState.rowSelection,
          };

          for (let i = startIndex; i <= endIndex; i++) {
            const row = rows[i];
            if (row) {
              newRowSelection[row.id] = selected;
            }
          }

          onRowSelectionChange(newRowSelection);
        }
      } else {
        onRowSelectionChange({
          ...currentState.rowSelection,
          [rowId]: selected,
        });
      }

      store.setState("lastClickedRowId", rowId);
    },
    [store, onRowSelectionChange],
  );

  const onRowHeightChange = React.useCallback(
    (updater: Updater<RowHeightValue>) => {
      const currentState = store.getState();
      const newRowHeight =
        typeof updater === "function"
          ? updater(currentState.rowHeight)
          : updater;
      store.setState("rowHeight", newRowHeight);
      propsRef.current.onRowHeightChange?.(newRowHeight);
    },
    [store, propsRef],
  );

  const onColumnClick = React.useCallback(
    (columnId: string) => {
      if (!propsRef.current.enableColumnSelection) {
        onSelectionClear();
        return;
      }

      selectColumn(columnId);
    },
    [propsRef, selectColumn, onSelectionClear],
  );

  const onPasteDialogOpenChange = React.useCallback(
    (open: boolean) => {
      if (!open) {
        store.setState("pasteDialog", {
          open: false,
          rowsNeeded: 0,
          clipboardText: "",
        });
      }
    },
    [store],
  );

  return {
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
  };
}

type UseDataGridCellEventsResult<TData> = ReturnType<typeof useDataGridCellEvents<TData>>;

export { type UseDataGridCellEventsResult, useDataGridCellEvents };
