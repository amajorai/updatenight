// biome-ignore lint/performance/noNamespaceImport: used extensively throughout the file

import type { UseDataGridStateResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-state";
import { getCellKey } from "@updatenight/ui/lib/data-grid/cell-key";
import {
	createEmptySelectionState,
	getRangeSelection,
} from "@updatenight/ui/lib/data-grid/selection";
import type {
	CellPosition,
	CellUpdate,
} from "@updatenight/ui/lib/data-grid/types";
import * as React from "react";

interface UseDataGridSelectionParams<TData> {
	columnIds: UseDataGridStateResult<TData>["columnIds"];
	getRowCount: UseDataGridStateResult<TData>["getRowCount"];
	propsRef: UseDataGridStateResult<TData>["propsRef"];
	store: UseDataGridStateResult<TData>["store"];
	tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function useDataGridSelection<TData>({
	columnIds,
	getRowCount,
	propsRef,
	store,
	tableRef,
}: UseDataGridSelectionParams<TData>) {
	const onDataUpdate = React.useCallback(
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: data update algorithm
		(updates: CellUpdate | CellUpdate[]) => {
			if (propsRef.current.readOnly) {
				return;
			}

			const updateArray = Array.isArray(updates) ? updates : [updates];

			if (updateArray.length === 0) {
				return;
			}

			const currentTable = tableRef.current;
			const currentData = propsRef.current.data;
			const rows = currentTable?.getRowModel().rows;

			const rowUpdatesMap = new Map<number, Omit<CellUpdate, "rowIndex">[]>();

			for (const update of updateArray) {
				if (rows && currentTable) {
					const row = rows[update.rowIndex];
					if (!row) {
						continue;
					}

					const originalData = row.original;
					const originalRowIndex = currentData.indexOf(originalData);

					const targetIndex =
						originalRowIndex === -1 ? update.rowIndex : originalRowIndex;

					const existingUpdates = rowUpdatesMap.get(targetIndex) ?? [];
					existingUpdates.push({
						columnId: update.columnId,
						value: update.value,
					});
					rowUpdatesMap.set(targetIndex, existingUpdates);
				} else {
					const existingUpdates = rowUpdatesMap.get(update.rowIndex) ?? [];
					existingUpdates.push({
						columnId: update.columnId,
						value: update.value,
					});
					rowUpdatesMap.set(update.rowIndex, existingUpdates);
				}
			}

			const newData: TData[] = new Array(currentData.length);

			for (let i = 0; i < currentData.length; i++) {
				const updates = rowUpdatesMap.get(i);
				const existingRow = currentData[i];

				if (!existingRow) {
					newData[i] = existingRow as TData;
					continue;
				}

				if (updates) {
					const updatedRow = { ...existingRow } as Record<string, unknown>;
					for (const { columnId, value } of updates) {
						updatedRow[columnId] = value;
					}
					newData[i] = updatedRow as TData;
				} else {
					newData[i] = existingRow;
				}
			}

			propsRef.current.onDataChange?.(newData);
		},
		[propsRef]
	);

	const getIsCellSelected = React.useCallback(
		(rowIndex: number, columnId: string) => {
			const currentSelectionState = store.getState().selectionState;
			return currentSelectionState.selectedCells.has(
				getCellKey(rowIndex, columnId)
			);
		},
		[store]
	);

	const onSelectionClear = React.useCallback(() => {
		store.batch(() => {
			store.setState("selectionState", createEmptySelectionState());
			store.setState("rowSelection", {});
		});
	}, [store]);

	const selectRange = React.useCallback(
		(start: CellPosition, end: CellPosition, isSelecting = false) => {
			store.setState(
				"selectionState",
				getRangeSelection(start, end, columnIds, isSelecting)
			);
		},
		[columnIds, store]
	);

	const selectAll = React.useCallback(() => {
		const rowCount = getRowCount();
		const firstColumnId = columnIds[0];
		const lastColumnId = columnIds.at(-1);

		if (rowCount === 0 || !firstColumnId || !lastColumnId) {
			store.setState("selectionState", createEmptySelectionState());
			return;
		}

		selectRange(
			{ rowIndex: 0, columnId: firstColumnId },
			{ rowIndex: rowCount - 1, columnId: lastColumnId }
		);
	}, [columnIds, getRowCount, selectRange, store]);

	const selectColumn = React.useCallback(
		(columnId: string) => {
			const rowCount = getRowCount();
			if (rowCount === 0) {
				return;
			}

			selectRange(
				{ rowIndex: 0, columnId },
				{ rowIndex: rowCount - 1, columnId }
			);
		},
		[getRowCount, selectRange]
	);

	return {
		getIsCellSelected,
		onDataUpdate,
		onSelectionClear,
		selectAll,
		selectColumn,
		selectRange,
	};
}

type UseDataGridSelectionResult<TData> = ReturnType<
	typeof useDataGridSelection<TData>
>;

export { type UseDataGridSelectionResult, useDataGridSelection };
