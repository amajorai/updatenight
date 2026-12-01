import * as React from "react";

import type { UseDataGridNavigationResult } from "@/hooks/use-data-grid-navigation";
import type { UseDataGridSelectionResult } from "@/hooks/use-data-grid-selection";
import type { UseDataGridStateResult } from "@/hooks/use-data-grid-state";
import {
  NON_NAVIGABLE_COLUMN_IDS,
  SCROLL_SYNC_RETRY_COUNT,
  VIEWPORT_OFFSET,
} from "@/hooks/use-data-grid-store";
import type { UseDataGridTableResult } from "@/hooks/use-data-grid-table";
import { getCellKey } from "@/lib/data-grid";
import type { CellPosition } from "@/types/data-grid";

interface UseDataGridRowActionsParams<TData> {
  cellMapRef: UseDataGridStateResult<TData>["cellMapRef"];
  dataGridRef: UseDataGridStateResult<TData>["dataGridRef"];
  focusGuardRef: UseDataGridStateResult<TData>["focusGuardRef"];
  footerRef: UseDataGridStateResult<TData>["footerRef"];
  headerRef: UseDataGridStateResult<TData>["headerRef"];
  onSelectionClear: UseDataGridSelectionResult<TData>["onSelectionClear"];
  propsRef: UseDataGridStateResult<TData>["propsRef"];
  releaseFocusGuard: UseDataGridNavigationResult<TData>["releaseFocusGuard"];
  rowMapRef: UseDataGridStateResult<TData>["rowMapRef"];
  rowVirtualizer: UseDataGridTableResult<TData>["rowVirtualizer"];
  store: UseDataGridStateResult<TData>["store"];
}

function useDataGridRowActions<TData>({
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
}: UseDataGridRowActionsParams<TData>) {
  const onScrollToRow = React.useCallback(
    async (opts: Partial<CellPosition>) => {
      const rowIndex = opts?.rowIndex ?? 0;
      const columnId = opts?.columnId;

      focusGuardRef.current = true;

      const navigableIds = propsRef.current.columns
        .map((c) => {
          if (c.id) return c.id;
          if ("accessorKey" in c) return c.accessorKey as string;
          return undefined;
        })
        .filter((id): id is string => Boolean(id))
        .filter((c) => !NON_NAVIGABLE_COLUMN_IDS.has(c));

      const targetColumnId = columnId ?? navigableIds[0];

      if (!targetColumnId) {
        releaseFocusGuard(true);
        return;
      }

      async function onScrollAndFocus(retryCount: number) {
        if (!targetColumnId) return;
        const currentRowCount = propsRef.current.data.length;

        // If the requested row doesn't exist yet, wait for data to update
        if (rowIndex >= currentRowCount && retryCount > 0) {
          await new Promise((resolve) => setTimeout(resolve, 50));
          await onScrollAndFocus(retryCount - 1);
          return;
        }

        const safeRowIndex = Math.min(
          rowIndex,
          Math.max(0, currentRowCount - 1),
        );

        const isBottomHalf = safeRowIndex > currentRowCount / 2;
        rowVirtualizer.scrollToIndex(safeRowIndex, {
          align: isBottomHalf ? "end" : "start",
        });

        await new Promise((resolve) => requestAnimationFrame(resolve));

        // Adjust scroll position to account for sticky header/footer
        const container = dataGridRef.current;
        const targetRow = rowMapRef.current.get(safeRowIndex);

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
            if (rowRect.top < viewportTop) {
              // Row is partially hidden by header - scroll up
              container.scrollTop -= viewportTop - rowRect.top;
            } else if (rowRect.bottom > viewportBottom) {
              // Row is partially hidden by footer - scroll down
              container.scrollTop += rowRect.bottom - viewportBottom;
            }
          }
        }

        store.batch(() => {
          store.setState("focusedCell", {
            rowIndex: safeRowIndex,
            columnId: targetColumnId,
          });
          store.setState("editingCell", null);
        });

        const cellKey = getCellKey(safeRowIndex, targetColumnId);
        const cellElement = cellMapRef.current.get(cellKey);

        if (cellElement) {
          cellElement.focus();
          releaseFocusGuard();
        } else if (retryCount > 0) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          await onScrollAndFocus(retryCount - 1);
        } else {
          dataGridRef.current?.focus();
          releaseFocusGuard();
        }
      }

      await onScrollAndFocus(SCROLL_SYNC_RETRY_COUNT);
    },
    [rowVirtualizer, propsRef, store, releaseFocusGuard],
  );

  const onRowAdd = React.useCallback(
    async (event?: React.MouseEvent<HTMLDivElement>) => {
      if (propsRef.current.readOnly || !propsRef.current.onRowAdd) return;

      const initialRowCount = propsRef.current.data.length;

      let result: Partial<CellPosition> | null;
      try {
        result = await propsRef.current.onRowAdd(event);
      } catch {
        // Callback threw an error, don't proceed with scroll/focus
        return;
      }

      if (result === null || event?.defaultPrevented) return;

      onSelectionClear();

      // Trust the returned rowIndex from the callback
      // onScrollToRow will handle retries if the row isn't rendered yet
      const targetRowIndex = result.rowIndex ?? initialRowCount;
      const targetColumnId = result.columnId;

      onScrollToRow({
        rowIndex: targetRowIndex,
        columnId: targetColumnId,
      });
    },
    [propsRef, onScrollToRow, onSelectionClear],
  );

  return {
    onRowAdd,
    onScrollToRow,
  };
}

type UseDataGridRowActionsResult<TData> = ReturnType<typeof useDataGridRowActions<TData>>;

export { type UseDataGridRowActionsResult, useDataGridRowActions };
