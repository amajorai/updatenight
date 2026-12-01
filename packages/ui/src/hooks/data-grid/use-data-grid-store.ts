import type {
	ColumnFiltersState,
	RowSelectionState,
	SortingState,
} from "@tanstack/react-table";
import type {
	CellPosition,
	ContextMenuState,
	PasteDialogState,
	RowHeightValue,
	SelectionState,
} from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: used extensively throughout the file
import * as React from "react";

interface DataGridState {
	columnFilters: ColumnFiltersState;
	contextMenu: ContextMenuState;
	cutCells: Set<string>;
	editingCell: CellPosition | null;
	focusedCell: CellPosition | null;
	lastClickedRowId: string | null;
	matchIndex: number;
	pasteDialog: PasteDialogState;
	rowHeight: RowHeightValue;
	rowSelection: RowSelectionState;
	searchMatches: CellPosition[];
	searchOpen: boolean;
	searchQuery: string;
	selectionState: SelectionState;
	sorting: SortingState;
}

interface DataGridStore {
	batch: (fn: () => void) => void;
	getState: () => DataGridState;
	notify: () => void;
	setState: <K extends keyof DataGridState>(
		key: K,
		value: DataGridState[K]
	) => void;
	subscribe: (callback: () => void) => () => void;
}

function useStore<T>(
	store: DataGridStore,
	selector: (state: DataGridState) => T
): T {
	const getSnapshot = React.useCallback(
		() => selector(store.getState()),
		[store, selector]
	);

	return React.useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}

export { type DataGridState, type DataGridStore, useStore };
