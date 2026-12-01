import type {
	ColumnFiltersState,
	RowSelectionState,
	SortingState,
} from "@tanstack/react-table";
// biome-ignore lint/performance/noNamespaceImport: used extensively throughout the file
import * as React from "react";
import type {
	CellPosition,
	ContextMenuState,
	PasteDialogState,
	RowHeightValue,
	SelectionState,
} from "@/src/types/data-grid";

const DEFAULT_ROW_HEIGHT = "short";
const OVERSCAN = 6;
const VIEWPORT_OFFSET = 1;
const HORIZONTAL_PAGE_SIZE = 5;
const SCROLL_SYNC_RETRY_COUNT = 16;
const MIN_COLUMN_SIZE = 60;
const MAX_COLUMN_SIZE = 800;
const SEARCH_SHORTCUT_KEY = "f";
const NON_NAVIGABLE_COLUMN_IDS = new Set(["select", "actions"]);

const DOMAIN_REGEX = /^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}.*)?$/;
const TRUTHY_BOOLEANS = new Set(["true", "1", "yes", "checked"]);
const VALID_BOOLEANS = new Set([
	"true",
	"false",
	"1",
	"0",
	"yes",
	"no",
	"checked",
	"unchecked",
]);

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

export {
	type DataGridState,
	type DataGridStore,
	DEFAULT_ROW_HEIGHT,
	DOMAIN_REGEX,
	HORIZONTAL_PAGE_SIZE,
	ISO_DATE_REGEX,
	MAX_COLUMN_SIZE,
	MIN_COLUMN_SIZE,
	NON_NAVIGABLE_COLUMN_IDS,
	OVERSCAN,
	SCROLL_SYNC_RETRY_COUNT,
	SEARCH_SHORTCUT_KEY,
	TRUTHY_BOOLEANS,
	useStore,
	VALID_BOOLEANS,
	VIEWPORT_OFFSET,
};
