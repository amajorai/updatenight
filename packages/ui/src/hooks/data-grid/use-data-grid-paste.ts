import type { UseDataGridCopyResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-copy";
import type { UseDataGridSelectionResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-selection";
import type { UseDataGridStateResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-state";
import {
	formatCellCount,
	getClearedCellUpdates,
	getColumnById,
	getPasteUpdates,
} from "@updatenight/ui/lib/data-grid/clipboard";
import { parseTsv } from "@updatenight/ui/lib/data-grid/tsv";
// biome-ignore lint/performance/noNamespaceImport: used extensively throughout the file
import * as React from "react";
import { toast } from "sonner";

const ROW_ADD_POLL_MS = 100;
const ROW_ADD_MAX_POLLS = 50;

interface UseDataGridPasteParams<TData> {
	dataGridRef: UseDataGridStateResult<TData>["dataGridRef"];
	getRowCount: UseDataGridStateResult<TData>["getRowCount"];
	navigableColumnIds: UseDataGridStateResult<TData>["navigableColumnIds"];
	onDataUpdate: UseDataGridSelectionResult<TData>["onDataUpdate"];
	propsRef: UseDataGridStateResult<TData>["propsRef"];
	restoreFocus: UseDataGridCopyResult<TData>["restoreFocus"];
	selectRange: UseDataGridSelectionResult<TData>["selectRange"];
	store: UseDataGridStateResult<TData>["store"];
	tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function useDataGridPaste<TData>({
	dataGridRef,
	getRowCount,
	navigableColumnIds,
	onDataUpdate,
	propsRef,
	restoreFocus,
	selectRange,
	store,
	tableRef,
}: UseDataGridPasteParams<TData>) {
	const onCellsPaste = React.useCallback(
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: paste algorithm
		async (expandRows = false) => {
			if (propsRef.current.readOnly) {
				return;
			}

			const currentState = store.getState();
			if (!currentState.focusedCell) {
				return;
			}

			if (!tableRef.current) {
				return;
			}

			try {
				let clipboardText = currentState.pasteDialog.clipboardText;

				if (!clipboardText) {
					clipboardText = await navigator.clipboard.readText();
					if (!clipboardText) {
						return;
					}
				}

				const pastedData = parseTsv(clipboardText, navigableColumnIds.length);

				const startRowIndex = currentState.focusedCell.rowIndex;
				const startColIndex = navigableColumnIds.indexOf(
					currentState.focusedCell.columnId
				);

				if (startColIndex === -1) {
					return;
				}

				const rowCount = getRowCount();
				const rowsNeeded = startRowIndex + pastedData.length - rowCount;

				if (
					rowsNeeded > 0 &&
					!expandRows &&
					propsRef.current.onRowAdd &&
					!currentState.pasteDialog.clipboardText
				) {
					store.setState("pasteDialog", {
						open: true,
						rowsNeeded,
						clipboardText,
					});
					return;
				}

				if (expandRows && rowsNeeded > 0) {
					const expectedRowCount = rowCount + rowsNeeded;

					if (propsRef.current.onRowsAdd) {
						await propsRef.current.onRowsAdd(rowsNeeded);
					} else if (propsRef.current.onRowAdd) {
						for (let i = 0; i < rowsNeeded; i++) {
							await propsRef.current.onRowAdd();
						}
					}

					// Wait until the added rows reach the table
					for (
						let polls = 0;
						getRowCount() < expectedRowCount && polls < ROW_ADD_MAX_POLLS;
						polls++
					) {
						await new Promise((resolve) =>
							setTimeout(resolve, ROW_ADD_POLL_MS)
						);
					}
				}

				const columnById = getColumnById(tableRef.current);
				const { updates, skipped, endRowIndex, endColIndex } = getPasteUpdates(
					pastedData,
					{
						columnById,
						navigableColumnIds,
						rowCount: getRowCount(),
						startColIndex,
						startRowIndex,
					}
				);

				if (updates.length > 0) {
					if (propsRef.current.onPaste) {
						await propsRef.current.onPaste(updates);
					}

					// A paste after a cut empties the cut cells in the same update
					const allUpdates = [...updates];
					if (currentState.cutCells.size > 0) {
						allUpdates.push(
							...getClearedCellUpdates(currentState.cutCells, columnById)
						);
						store.setState("cutCells", new Set());
					}

					onDataUpdate(allUpdates);

					const skippedText = skipped > 0 ? `, ${skipped} skipped` : "";
					toast.success(
						`${formatCellCount(updates.length)} pasted${skippedText}`
					);

					const endColumnId = navigableColumnIds[endColIndex];
					if (endColumnId) {
						selectRange(
							{
								rowIndex: startRowIndex,
								columnId: currentState.focusedCell.columnId,
							},
							{ rowIndex: endRowIndex, columnId: endColumnId }
						);
					}

					restoreFocus(dataGridRef.current);
				} else if (skipped > 0) {
					toast.error(
						`${formatCellCount(skipped)} skipped pasting for invalid data`
					);
				}

				if (currentState.pasteDialog.open) {
					store.setState("pasteDialog", {
						open: false,
						rowsNeeded: 0,
						clipboardText: "",
					});
				}
			} catch (error) {
				toast.error(
					error instanceof Error
						? error.message
						: "Failed to paste. Please try again."
				);
			}
		},
		[
			dataGridRef,
			store,
			getRowCount,
			navigableColumnIds,
			propsRef,
			tableRef,
			onDataUpdate,
			selectRange,
			restoreFocus,
		]
	);

	return {
		onCellsPaste,
	};
}

type UseDataGridPasteResult<TData> = ReturnType<typeof useDataGridPaste<TData>>;

export { type UseDataGridPasteResult, useDataGridPaste };
