import * as React from "react";

import type { UseDataGridCellEventsResult } from "@/hooks/use-data-grid-cell-events";
import type { UseDataGridCopyResult } from "@/hooks/use-data-grid-copy";
import {
  applyNavigationKey,
  clearSelectedCells,
  deleteSelectedRows,
} from "@/hooks/use-data-grid-keydown-helpers";
import type { UseDataGridNavigationResult } from "@/hooks/use-data-grid-navigation";
import type { UseDataGridPasteResult } from "@/hooks/use-data-grid-paste";
import type { UseDataGridRowActionsResult } from "@/hooks/use-data-grid-row-actions";
import type { UseDataGridSearchResult } from "@/hooks/use-data-grid-search";
import type { UseDataGridSelectionResult } from "@/hooks/use-data-grid-selection";
import type { UseDataGridStateResult } from "@/hooks/use-data-grid-state";
import {
  SEARCH_SHORTCUT_KEY,
  VIEWPORT_OFFSET,
} from "@/hooks/use-data-grid-store";
import { getCellKey, scrollCellIntoView } from "@/lib/data-grid";
import type { NavigationDirection } from "@/types/data-grid";

interface UseDataGridKeyDownParams<TData> {
  blurCell: UseDataGridCellEventsResult<TData>["blurCell"];
  cellMapRef: UseDataGridStateResult<TData>["cellMapRef"];
  dataGridRef: UseDataGridStateResult<TData>["dataGridRef"];
  dir: UseDataGridStateResult<TData>["dir"];
  footerRef: UseDataGridStateResult<TData>["footerRef"];
  headerRef: UseDataGridStateResult<TData>["headerRef"];
  navigableColumnIds: UseDataGridStateResult<TData>["navigableColumnIds"];
  navigateCell: UseDataGridNavigationResult<TData>["navigateCell"];
  onCellsCopy: UseDataGridCopyResult<TData>["onCellsCopy"];
  onCellsCut: UseDataGridCopyResult<TData>["onCellsCut"];
  onCellsPaste: UseDataGridPasteResult<TData>["onCellsPaste"];
  onDataUpdate: UseDataGridSelectionResult<TData>["onDataUpdate"];
  onNavigateToNextMatch: UseDataGridSearchResult<TData>["onNavigateToNextMatch"];
  onNavigateToPrevMatch: UseDataGridSearchResult<TData>["onNavigateToPrevMatch"];
  onRowsDelete: UseDataGridNavigationResult<TData>["onRowsDelete"];
  onScrollToRow: UseDataGridRowActionsResult<TData>["onScrollToRow"];
  onSearchOpenChange: UseDataGridSearchResult<TData>["onSearchOpenChange"];
  onSelectionClear: UseDataGridSelectionResult<TData>["onSelectionClear"];
  propsRef: UseDataGridStateResult<TData>["propsRef"];
  restoreFocus: UseDataGridCopyResult<TData>["restoreFocus"];
  rowMapRef: UseDataGridStateResult<TData>["rowMapRef"];
  rowVirtualizerRef: UseDataGridStateResult<TData>["rowVirtualizerRef"];
  selectAll: UseDataGridSelectionResult<TData>["selectAll"];
  selectRange: UseDataGridSelectionResult<TData>["selectRange"];
  store: UseDataGridStateResult<TData>["store"];
  tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function useDataGridKeyDown<TData>({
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
}: UseDataGridKeyDownParams<TData>) {
  const onDataGridKeyDown = React.useCallback(
    (event: KeyboardEvent) => {
      const currentState = store.getState();
      const { key, ctrlKey, metaKey, shiftKey, altKey } = event;
      const isCtrlPressed = ctrlKey || metaKey;

      if (
        propsRef.current.enableSearch &&
        isCtrlPressed &&
        !shiftKey &&
        key === SEARCH_SHORTCUT_KEY
      ) {
        event.preventDefault();
        onSearchOpenChange(true);
        return;
      }

      if (
        propsRef.current.enableSearch &&
        currentState.searchOpen &&
        !currentState.editingCell
      ) {
        if (key === "Enter") {
          event.preventDefault();
          if (shiftKey) {
            onNavigateToPrevMatch();
          } else {
            onNavigateToNextMatch();
          }
          return;
        }
        if (key === "Escape") {
          event.preventDefault();
          onSearchOpenChange(false);
          return;
        }
        return;
      }

      // Cell editing keyboard events (Enter, Tab, Escape) are handled by the cell variants
      // to ensure proper value commitment before navigation
      if (currentState.editingCell) return;

      if (
        isCtrlPressed &&
        (key === "Backspace" || key === "Delete") &&
        !propsRef.current.readOnly &&
        propsRef.current.onRowsDelete
      ) {
        deleteSelectedRows<TData>({
          currentState,
          event,
          onRowsDelete,
          tableRef,
        });
        return;
      }

      if (!currentState.focusedCell) return;

      let direction: NavigationDirection | null = null;

      if (isCtrlPressed && !shiftKey && key === "a") {
        event.preventDefault();
        selectAll();
        return;
      }

      if (isCtrlPressed && !shiftKey && key === "c") {
        event.preventDefault();
        onCellsCopy();
        return;
      }

      if (
        isCtrlPressed &&
        !shiftKey &&
        key === "x" &&
        !propsRef.current.readOnly
      ) {
        event.preventDefault();
        onCellsCut();
        return;
      }

      if (
        propsRef.current.enablePaste &&
        isCtrlPressed &&
        !shiftKey &&
        key === "v" &&
        !propsRef.current.readOnly
      ) {
        event.preventDefault();
        onCellsPaste();
        return;
      }

      if (
        (key === "Delete" || key === "Backspace") &&
        !isCtrlPressed &&
        !propsRef.current.readOnly
      ) {
        clearSelectedCells<TData>({
          currentState,
          event,
          onDataUpdate,
          onSelectionClear,
          store,
          tableRef,
        });
        return;
      }

      if (
        key === "Enter" &&
        shiftKey &&
        !propsRef.current.readOnly &&
        propsRef.current.onRowAdd
      ) {
        event.preventDefault();
        const initialRowCount = propsRef.current.data.length;
        const currentColumnId = currentState.focusedCell.columnId;

        Promise.resolve(propsRef.current.onRowAdd())
          .then(async (result) => {
            if (result === null) return;

            onSelectionClear();

            const targetRowIndex = result.rowIndex ?? initialRowCount;
            const targetColumnId = result.columnId ?? currentColumnId;

            onScrollToRow({
              rowIndex: targetRowIndex,
              columnId: targetColumnId,
            });
          })
          .catch(() => {
            // Callback threw an error, don't proceed with scroll/focus
          });
        return;
      }

      switch (key) {
        case "ArrowUp":
          if (altKey && !isCtrlPressed && !shiftKey) {
            direction = "pageup";
          } else if (isCtrlPressed && shiftKey) {
            const selectionEdge =
              currentState.selectionState.selectionRange?.end ||
              currentState.focusedCell;
            const currentColIndex = navigableColumnIds.indexOf(
              selectionEdge.columnId,
            );
            const selectionStart =
              currentState.selectionState.selectionRange?.start ||
              currentState.focusedCell;

            selectRange(selectionStart, {
              rowIndex: 0,
              columnId:
                navigableColumnIds[currentColIndex] ?? selectionEdge.columnId,
            });

            const rowVirtualizer = rowVirtualizerRef.current;
            if (rowVirtualizer) {
              rowVirtualizer.scrollToIndex(0, { align: "start" });
            }

            restoreFocus(dataGridRef.current);

            event.preventDefault();
            return;
          } else if (isCtrlPressed && !shiftKey) {
            direction = "ctrl+up";
          } else {
            direction = "up";
          }
          break;
        case "ArrowDown":
          if (altKey && !isCtrlPressed && !shiftKey) {
            direction = "pagedown";
          } else if (isCtrlPressed && shiftKey) {
            const rowCount =
              tableRef.current?.getRowModel().rows.length ||
              propsRef.current.data.length;
            const selectionEdge =
              currentState.selectionState.selectionRange?.end ||
              currentState.focusedCell;
            const currentColIndex = navigableColumnIds.indexOf(
              selectionEdge.columnId,
            );
            const selectionStart =
              currentState.selectionState.selectionRange?.start ||
              currentState.focusedCell;

            selectRange(selectionStart, {
              rowIndex: Math.max(0, rowCount - 1),
              columnId:
                navigableColumnIds[currentColIndex] ?? selectionEdge.columnId,
            });

            const rowVirtualizer = rowVirtualizerRef.current;
            if (rowVirtualizer) {
              rowVirtualizer.scrollToIndex(Math.max(0, rowCount - 1), {
                align: "end",
              });
            }

            restoreFocus(dataGridRef.current);

            event.preventDefault();
            return;
          } else if (isCtrlPressed && !shiftKey) {
            direction = "ctrl+down";
          } else {
            direction = "down";
          }
          break;
        case "ArrowLeft":
          if (isCtrlPressed && shiftKey) {
            const selectionEdge =
              currentState.selectionState.selectionRange?.end ||
              currentState.focusedCell;
            const selectionStart =
              currentState.selectionState.selectionRange?.start ||
              currentState.focusedCell;
            const targetColumnId =
              dir === "rtl"
                ? navigableColumnIds[navigableColumnIds.length - 1]
                : navigableColumnIds[0];

            if (targetColumnId) {
              selectRange(selectionStart, {
                rowIndex: selectionEdge.rowIndex,
                columnId: targetColumnId,
              });

              const container = dataGridRef.current;
              const cellKey = getCellKey(
                selectionEdge.rowIndex,
                targetColumnId,
              );
              const targetCell = cellMapRef.current.get(cellKey);
              if (container && targetCell) {
                scrollCellIntoView({
                  container,
                  targetCell,
                  tableRef,
                  viewportOffset: VIEWPORT_OFFSET,
                  direction: "home",
                  isRtl: dir === "rtl",
                });
              }

              restoreFocus(container);
            }
            event.preventDefault();
            return;
          } else if (isCtrlPressed && !shiftKey) {
            direction = "home";
          } else {
            direction = "left";
          }
          break;
        case "ArrowRight":
          if (isCtrlPressed && shiftKey) {
            const selectionEdge =
              currentState.selectionState.selectionRange?.end ||
              currentState.focusedCell;
            const selectionStart =
              currentState.selectionState.selectionRange?.start ||
              currentState.focusedCell;
            const targetColumnId =
              dir === "rtl"
                ? navigableColumnIds[0]
                : navigableColumnIds[navigableColumnIds.length - 1];

            if (targetColumnId) {
              selectRange(selectionStart, {
                rowIndex: selectionEdge.rowIndex,
                columnId: targetColumnId,
              });

              const container = dataGridRef.current;
              const cellKey = getCellKey(
                selectionEdge.rowIndex,
                targetColumnId,
              );
              const targetCell = cellMapRef.current.get(cellKey);
              if (container && targetCell) {
                scrollCellIntoView({
                  container,
                  targetCell,
                  tableRef,
                  viewportOffset: VIEWPORT_OFFSET,
                  direction: "end",
                  isRtl: dir === "rtl",
                });
              }

              restoreFocus(container);
            }
            event.preventDefault();
            return;
          } else if (isCtrlPressed && !shiftKey) {
            direction = "end";
          } else {
            direction = "right";
          }
          break;
        case "Home":
          direction = isCtrlPressed ? "ctrl+home" : "home";
          break;
        case "End":
          direction = isCtrlPressed ? "ctrl+end" : "end";
          break;
        case "PageUp":
          direction = altKey ? "pageleft" : "pageup";
          break;
        case "PageDown":
          direction = altKey ? "pageright" : "pagedown";
          break;
        case "Escape":
          event.preventDefault();
          if (
            currentState.selectionState.selectedCells.size > 0 ||
            Object.keys(currentState.rowSelection).length > 0
          ) {
            onSelectionClear();
          } else {
            blurCell();
          }
          return;
        case "Tab":
          event.preventDefault();
          if (dir === "rtl") {
            direction = event.shiftKey ? "right" : "left";
          } else {
            direction = event.shiftKey ? "left" : "right";
          }
          break;
      }

      applyNavigationKey<TData>({
        cellMapRef,
        currentState,
        dataGridRef,
        dir,
        direction,
        event,
        footerRef,
        headerRef,
        key,
        navigableColumnIds,
        navigateCell,
        onSelectionClear,
        propsRef,
        restoreFocus,
        rowMapRef,
        rowVirtualizerRef,
        selectRange,
        shiftKey,
        tableRef,
      });
    },
    [
      dir,
      store,
      propsRef,
      blurCell,
      navigateCell,
      selectAll,
      onCellsCopy,
      onCellsCut,
      onCellsPaste,
      onDataUpdate,
      onSelectionClear,
      navigableColumnIds,
      selectRange,
      onSearchOpenChange,
      onNavigateToNextMatch,
      onNavigateToPrevMatch,
      onRowsDelete,
      restoreFocus,
      onScrollToRow,
    ],
  );

  return {
    onDataGridKeyDown,
  };
}

type UseDataGridKeyDownResult<TData> = ReturnType<typeof useDataGridKeyDown<TData>>;

export { type UseDataGridKeyDownResult, useDataGridKeyDown };
