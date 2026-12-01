import type { UseDataGridStateResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-state";
import {
	formatCellCount,
	serializeCellsToTsv,
} from "@updatenight/ui/lib/data-grid/clipboard";
import { getActiveCellKeys } from "@updatenight/ui/lib/data-grid/selection";
// biome-ignore lint/performance/noNamespaceImport: used extensively throughout the file
import * as React from "react";
import { toast } from "sonner";

interface UseDataGridCopyParams<TData> {
	propsRef: UseDataGridStateResult<TData>["propsRef"];
	store: UseDataGridStateResult<TData>["store"];
	tableRef: UseDataGridStateResult<TData>["tableRef"];
}

const PAST_TENSE = { copy: "copied", cut: "cut" } as const;

function useDataGridCopy<TData>({
	propsRef,
	store,
	tableRef,
}: UseDataGridCopyParams<TData>) {
	/**
	 * Writes the selected cells (or the focused cell) to the clipboard. A cut
	 * marks the cells to be emptied by the next paste; a copy drops that mark.
	 */
	const writeSelection = React.useCallback(
		async (mode: "copy" | "cut") => {
			const table = tableRef.current;
			if (!table || (mode === "cut" && propsRef.current.readOnly)) {
				return;
			}

			const currentState = store.getState();
			const copied = serializeCellsToTsv(
				table,
				getActiveCellKeys(currentState.selectionState, currentState.focusedCell)
			);
			if (!copied) {
				return;
			}

			try {
				await navigator.clipboard.writeText(copied.tsv);

				if (mode === "cut") {
					store.setState("cutCells", new Set(copied.cellKeys));
				} else if (store.getState().cutCells.size > 0) {
					store.setState("cutCells", new Set());
				}

				toast.success(
					`${formatCellCount(copied.cellKeys.length)} ${PAST_TENSE[mode]}`
				);
			} catch (error) {
				toast.error(
					error instanceof Error
						? error.message
						: `Failed to ${mode} to clipboard`
				);
			}
		},
		[store, propsRef, tableRef]
	);

	const onCellsCopy = React.useCallback(
		() => writeSelection("copy"),
		[writeSelection]
	);

	const onCellsCut = React.useCallback(
		() => writeSelection("cut"),
		[writeSelection]
	);

	const restoreFocus = React.useCallback((element: HTMLDivElement | null) => {
		if (element && document.activeElement !== element) {
			requestAnimationFrame(() => {
				element.focus();
			});
		}
	}, []);

	return {
		onCellsCopy,
		onCellsCut,
		restoreFocus,
	};
}

type UseDataGridCopyResult<TData> = ReturnType<typeof useDataGridCopy<TData>>;

export { type UseDataGridCopyResult, useDataGridCopy };
