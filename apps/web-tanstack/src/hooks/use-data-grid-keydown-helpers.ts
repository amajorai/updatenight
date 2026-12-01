import type { UseDataGridCopyResult } from "@/hooks/use-data-grid-copy";
import type { UseDataGridNavigationResult } from "@/hooks/use-data-grid-navigation";
import type { UseDataGridSelectionResult } from "@/hooks/use-data-grid-selection";
import type { UseDataGridStateResult } from "@/hooks/use-data-grid-state";
import {
  type DataGridState,
  VIEWPORT_OFFSET,
} from "@/hooks/use-data-grid-store";
import {
  getCellKey,
  getEmptyCellValue,
  parseCellKey,
  scrollCellIntoView,
} from "@/lib/data-grid";
import type { NavigationDirection } from "@/types/data-grid";

interface DeleteSelectedRowsParams<TData> {
  currentState: DataGridState;
  event: KeyboardEvent;
  onRowsDelete: UseDataGridNavigationResult<TData>["onRowsDelete"];
  tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function deleteSelectedRows<TData>({
  currentState,
  event,
  onRowsDelete,
  tableRef,
}: DeleteSelectedRowsParams<TData>) {
  const rowIndices = new Set<number>();

  const selectedRowIds = Object.keys(currentState.rowSelection);
  if (selectedRowIds.length > 0) {
    const currentTable = tableRef.current;
    const rows = currentTable?.getRowModel().rows ?? [];
    for (const row of rows) {
      if (currentState.rowSelection[row.id]) {
        rowIndices.add(row.index);
      }
    }
  } else if (currentState.selectionState.selectedCells.size > 0) {
    for (const cellKey of currentState.selectionState.selectedCells) {
      const { rowIndex } = parseCellKey(cellKey);
      rowIndices.add(rowIndex);
    }
  } else if (currentState.focusedCell) {
    rowIndices.add(currentState.focusedCell.rowIndex);
  }

  if (rowIndices.size > 0) {
    event.preventDefault();
    onRowsDelete(Array.from(rowIndices));
  }
}

interface ClearSelectedCellsParams<TData> {
  currentState: DataGridState;
  event: KeyboardEvent;
  onDataUpdate: UseDataGridSelectionResult<TData>["onDataUpdate"];
  onSelectionClear: UseDataGridSelectionResult<TData>["onSelectionClear"];
  store: UseDataGridStateResult<TData>["store"];
  tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function clearSelectedCells<TData>({
  currentState,
  event,
  onDataUpdate,
  onSelectionClear,
  store,
  tableRef,
}: ClearSelectedCellsParams<TData>) {
  const cellsToClear =
    currentState.selectionState.selectedCells.size > 0
      ? Array.from(currentState.selectionState.selectedCells)
      : currentState.focusedCell
        ? [
            getCellKey(
              currentState.focusedCell.rowIndex,
              currentState.focusedCell.columnId,
            ),
          ]
        : [];

  if (cellsToClear.length > 0) {
    event.preventDefault();

    const updates: Array<{
      rowIndex: number;
      columnId: string;
      value: unknown;
    }> = [];

    const currentTable = tableRef.current;
    const tableColumns = currentTable?.getAllColumns() ?? [];
    const columnById = new Map(tableColumns.map((c) => [c.id, c]));

    for (const cellKey of cellsToClear) {
      const { rowIndex, columnId } = parseCellKey(cellKey);
      const column = columnById.get(columnId);
      const cellVariant = column?.columnDef?.meta?.cell?.variant;
      const emptyValue = getEmptyCellValue(cellVariant);
      updates.push({ rowIndex, columnId, value: emptyValue });
    }

    onDataUpdate(updates);

    if (currentState.selectionState.selectedCells.size > 0) {
      onSelectionClear();
    }

    if (currentState.cutCells.size > 0) {
      store.setState("cutCells", new Set());
    }
  }
}

interface ApplyNavigationKeyParams<TData> {
  cellMapRef: UseDataGridStateResult<TData>["cellMapRef"];
  currentState: DataGridState;
  dataGridRef: UseDataGridStateResult<TData>["dataGridRef"];
  dir: UseDataGridStateResult<TData>["dir"];
  direction: NavigationDirection | null;
  event: KeyboardEvent;
  footerRef: UseDataGridStateResult<TData>["footerRef"];
  headerRef: UseDataGridStateResult<TData>["headerRef"];
  key: string;
  navigableColumnIds: UseDataGridStateResult<TData>["navigableColumnIds"];
  navigateCell: UseDataGridNavigationResult<TData>["navigateCell"];
  onSelectionClear: UseDataGridSelectionResult<TData>["onSelectionClear"];
  propsRef: UseDataGridStateResult<TData>["propsRef"];
  restoreFocus: UseDataGridCopyResult<TData>["restoreFocus"];
  rowMapRef: UseDataGridStateResult<TData>["rowMapRef"];
  rowVirtualizerRef: UseDataGridStateResult<TData>["rowVirtualizerRef"];
  selectRange: UseDataGridSelectionResult<TData>["selectRange"];
  shiftKey: boolean;
  tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function applyNavigationKey<TData>({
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
}: ApplyNavigationKeyParams<TData>) {
  if (direction) {
    event.preventDefault();

    if (shiftKey && key !== "Tab" && currentState.focusedCell) {
      const selectionEdge =
        currentState.selectionState.selectionRange?.end ||
        currentState.focusedCell;

      const currentColIndex = navigableColumnIds.indexOf(
        selectionEdge.columnId,
      );
      let newRowIndex = selectionEdge.rowIndex;
      let newColumnId = selectionEdge.columnId;

      const isRtl = dir === "rtl";

      const rowCount =
        tableRef.current?.getRowModel().rows.length ||
        propsRef.current.data.length;

      switch (direction) {
        case "up":
          newRowIndex = Math.max(0, selectionEdge.rowIndex - 1);
          break;
        case "down":
          newRowIndex = Math.min(rowCount - 1, selectionEdge.rowIndex + 1);
          break;
        case "left":
          if (isRtl) {
            if (currentColIndex < navigableColumnIds.length - 1) {
              const nextColumnId = navigableColumnIds[currentColIndex + 1];
              if (nextColumnId) newColumnId = nextColumnId;
            }
          } else {
            if (currentColIndex > 0) {
              const prevColumnId = navigableColumnIds[currentColIndex - 1];
              if (prevColumnId) newColumnId = prevColumnId;
            }
          }
          break;
        case "right":
          if (isRtl) {
            if (currentColIndex > 0) {
              const prevColumnId = navigableColumnIds[currentColIndex - 1];
              if (prevColumnId) newColumnId = prevColumnId;
            }
          } else {
            if (currentColIndex < navigableColumnIds.length - 1) {
              const nextColumnId = navigableColumnIds[currentColIndex + 1];
              if (nextColumnId) newColumnId = nextColumnId;
            }
          }
          break;
        case "home":
          if (navigableColumnIds.length > 0) {
            newColumnId = navigableColumnIds[0] ?? newColumnId;
          }
          break;
        case "end":
          if (navigableColumnIds.length > 0) {
            newColumnId =
              navigableColumnIds[navigableColumnIds.length - 1] ??
              newColumnId;
          }
          break;
      }

      const selectionStart =
        currentState.selectionState.selectionRange?.start ||
        currentState.focusedCell;

      selectRange(selectionStart, {
        rowIndex: newRowIndex,
        columnId: newColumnId,
      });

      const container = dataGridRef.current;
      const targetRow = rowMapRef.current.get(newRowIndex);
      const cellKey = getCellKey(newRowIndex, newColumnId);
      const targetCell = cellMapRef.current.get(cellKey);

      if (
        newRowIndex !== selectionEdge.rowIndex &&
        (direction === "up" || direction === "down")
      ) {
        if (container && targetRow) {
          const containerRect = container.getBoundingClientRect();
          const headerHeight =
            headerRef.current?.getBoundingClientRect().height ?? 0;
          const footerHeight =
            footerRef.current?.getBoundingClientRect().height ?? 0;

          const viewportTop =
            containerRect.top + headerHeight + VIEWPORT_OFFSET;
          const viewportBottom =
            containerRect.bottom - footerHeight - VIEWPORT_OFFSET;

          const rowRect = targetRow.getBoundingClientRect();
          const isFullyVisible =
            rowRect.top >= viewportTop && rowRect.bottom <= viewportBottom;

          if (!isFullyVisible) {
            const scrollNeeded =
              direction === "down"
                ? rowRect.bottom - viewportBottom
                : viewportTop - rowRect.top;

            if (direction === "down") {
              container.scrollTop += scrollNeeded;
            } else {
              container.scrollTop -= scrollNeeded;
            }

            restoreFocus(container);
          }
        } else {
          const rowVirtualizer = rowVirtualizerRef.current;
          if (rowVirtualizer) {
            const align = direction === "up" ? "start" : "end";
            rowVirtualizer.scrollToIndex(newRowIndex, { align });

            restoreFocus(container);
          }
        }
      }

      if (
        newColumnId !== selectionEdge.columnId &&
        (direction === "left" ||
          direction === "right" ||
          direction === "home" ||
          direction === "end")
      ) {
        if (container && targetCell) {
          scrollCellIntoView({
            container,
            targetCell,
            tableRef,
            viewportOffset: VIEWPORT_OFFSET,
            direction,
            isRtl,
          });
        }
      }
    } else {
      if (currentState.selectionState.selectedCells.size > 0) {
        onSelectionClear();
      }
      navigateCell(direction);
    }
  }
}

export { applyNavigationKey, clearSelectedCells, deleteSelectedRows };
