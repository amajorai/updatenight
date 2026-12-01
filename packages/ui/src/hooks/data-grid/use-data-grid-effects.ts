// biome-ignore lint/performance/noNamespaceImport: used extensively throughout the file

import type { UseDataGridProps } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import type { UseDataGridCellEventsResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-cell-events";
import type { UseDataGridKeyDownResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-keydown";
import type { UseDataGridNavigationResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-navigation";
import type { UseDataGridSearchResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-search";
import type { UseDataGridSelectionResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-selection";
import type { UseDataGridStateResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-state";
import type { UseDataGridTableResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-table";
import { useIsomorphicLayoutEffect } from "@updatenight/ui/hooks/use-isomorphic-layout-effect";
import { getCellKey } from "@updatenight/ui/lib/data-grid/cell-key";
import { SEARCH_SHORTCUT_KEY } from "@updatenight/ui/lib/data-grid/constants";
import { getIsInPopover } from "@updatenight/ui/lib/data-grid/dom";
import type { SearchState } from "@updatenight/ui/lib/data-grid/types";
import * as React from "react";

interface UseDataGridEffectsParams<TData> {
	blurCell: UseDataGridCellEventsResult<TData>["blurCell"];
	cellMapRef: UseDataGridStateResult<TData>["cellMapRef"];
	columns: UseDataGridProps<TData>["columns"];
	data: UseDataGridProps<TData>["data"];
	dataGridRef: UseDataGridStateResult<TData>["dataGridRef"];
	focusCell: UseDataGridNavigationResult<TData>["focusCell"];
	focusGuardRef: UseDataGridStateResult<TData>["focusGuardRef"];
	matchIndex: UseDataGridStateResult<TData>["matchIndex"];
	navigableColumnIds: UseDataGridStateResult<TData>["navigableColumnIds"];
	onDataGridKeyDown: UseDataGridKeyDownResult<TData>["onDataGridKeyDown"];
	onNavigateToNextMatch: UseDataGridSearchResult<TData>["onNavigateToNextMatch"];
	onNavigateToPrevMatch: UseDataGridSearchResult<TData>["onNavigateToPrevMatch"];
	onSearch: UseDataGridSearchResult<TData>["onSearch"];
	onSearchOpenChange: UseDataGridSearchResult<TData>["onSearchOpenChange"];
	onSearchQueryChange: UseDataGridSearchResult<TData>["onSearchQueryChange"];
	onSelectionClear: UseDataGridSelectionResult<TData>["onSelectionClear"];
	propsRef: UseDataGridStateResult<TData>["propsRef"];
	rowHeight: UseDataGridStateResult<TData>["rowHeight"];
	rowVirtualizer: UseDataGridTableResult<TData>["rowVirtualizer"];
	searchMatches: UseDataGridStateResult<TData>["searchMatches"];
	searchOpen: UseDataGridStateResult<TData>["searchOpen"];
	searchQuery: UseDataGridStateResult<TData>["searchQuery"];
	store: UseDataGridStateResult<TData>["store"];
	table: UseDataGridTableResult<TData>["table"];
}

function useDataGridEffects<TData>({
	blurCell,
	cellMapRef,
	columns,
	data,
	dataGridRef,
	focusCell,
	focusGuardRef,
	matchIndex,
	navigableColumnIds,
	onDataGridKeyDown,
	onNavigateToNextMatch,
	onNavigateToPrevMatch,
	onSearch,
	onSearchOpenChange,
	onSearchQueryChange,
	onSelectionClear,
	propsRef,
	rowHeight,
	rowVirtualizer,
	searchMatches,
	searchOpen,
	searchQuery,
	store,
	table,
}: UseDataGridEffectsParams<TData>) {
	const searchState = React.useMemo<SearchState | undefined>(() => {
		if (!propsRef.current.enableSearch) {
			return;
		}

		return {
			searchMatches,
			matchIndex,
			searchOpen,
			onSearchOpenChange,
			searchQuery,
			onSearchQueryChange,
			onSearch,
			onNavigateToNextMatch,
			onNavigateToPrevMatch,
		};
	}, [
		propsRef,
		searchMatches,
		matchIndex,
		searchOpen,
		onSearchOpenChange,
		searchQuery,
		onSearchQueryChange,
		onSearch,
		onNavigateToNextMatch,
		onNavigateToPrevMatch,
	]);

	React.useEffect(() => {
		const dataGridElement = dataGridRef.current;
		if (!dataGridElement) {
			return;
		}

		dataGridElement.addEventListener("keydown", onDataGridKeyDown);
		return () => {
			dataGridElement.removeEventListener("keydown", onDataGridKeyDown);
		};
	}, [onDataGridKeyDown]);

	React.useEffect(() => {
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: global keyboard shortcut handler
		function onGlobalKeyDown(event: KeyboardEvent) {
			const dataGridElement = dataGridRef.current;
			if (!dataGridElement) {
				return;
			}

			const target = event.target;
			if (!(target instanceof HTMLElement)) {
				return;
			}

			const { key, ctrlKey, metaKey, shiftKey } = event;
			const isCommandPressed = ctrlKey || metaKey;

			if (
				propsRef.current.enableSearch &&
				isCommandPressed &&
				!shiftKey &&
				key === SEARCH_SHORTCUT_KEY
			) {
				const isInInput =
					target.tagName === "INPUT" || target.tagName === "TEXTAREA";
				const isInDataGrid = dataGridElement.contains(target);
				const isInSearchInput = target.closest('[role="search"]') !== null;

				if (isInDataGrid || isInSearchInput || !isInInput) {
					event.preventDefault();
					event.stopPropagation();

					const nextSearchOpen = !store.getState().searchOpen;
					onSearchOpenChange(nextSearchOpen);

					if (nextSearchOpen && !isInDataGrid && !isInSearchInput) {
						requestAnimationFrame(() => {
							dataGridElement.focus();
						});
					}
					return;
				}
			}

			const isInDataGrid = dataGridElement.contains(target);
			if (!isInDataGrid) {
				return;
			}

			if (key === "Escape") {
				const currentState = store.getState();
				const hasSelections =
					currentState.selectionState.selectedCells.size > 0 ||
					Object.keys(currentState.rowSelection).length > 0;

				if (hasSelections) {
					event.preventDefault();
					event.stopPropagation();
					onSelectionClear();
				}
			}
		}

		window.addEventListener("keydown", onGlobalKeyDown, true);
		return () => {
			window.removeEventListener("keydown", onGlobalKeyDown, true);
		};
	}, [propsRef, onSearchOpenChange, store, onSelectionClear]);

	React.useEffect(() => {
		const currentState = store.getState();
		const autoFocus = propsRef.current.autoFocus;

		if (
			autoFocus &&
			data.length > 0 &&
			columns.length > 0 &&
			!currentState.focusedCell &&
			navigableColumnIds.length > 0
		) {
			const rafId = requestAnimationFrame(() => {
				if (typeof autoFocus === "object") {
					const { rowIndex, columnId } = autoFocus;
					if (columnId) {
						focusCell(rowIndex ?? 0, columnId);
					}
					return;
				}

				const firstColumnId = navigableColumnIds[0];
				if (firstColumnId) {
					focusCell(0, firstColumnId);
				}
			});
			return () => cancelAnimationFrame(rafId);
		}
	}, [store, propsRef, data, columns, navigableColumnIds, focusCell]);

	// Restore focus to container when virtualized cells are unmounted
	React.useEffect(() => {
		const container = dataGridRef.current;
		if (!container) {
			return;
		}

		function onFocusOut(event: FocusEvent) {
			if (focusGuardRef.current) {
				return;
			}

			const currentContainer = dataGridRef.current;
			if (!currentContainer) {
				return;
			}

			const currentState = store.getState();

			if (!currentState.focusedCell || currentState.editingCell) {
				return;
			}

			const relatedTarget = event.relatedTarget;

			const isFocusMovingOutsideGrid = !(
				relatedTarget && currentContainer.contains(relatedTarget as Node)
			);

			const isFocusMovingToPopover = getIsInPopover(relatedTarget);

			if (isFocusMovingOutsideGrid && !isFocusMovingToPopover) {
				const { rowIndex, columnId } = currentState.focusedCell;
				const cellKey = getCellKey(rowIndex, columnId);
				const cellElement = cellMapRef.current.get(cellKey);

				requestAnimationFrame(() => {
					if (focusGuardRef.current) {
						return;
					}

					if (cellElement && document.body.contains(cellElement)) {
						cellElement.focus();
					} else {
						currentContainer.focus();
					}
				});
			}
		}

		container.addEventListener("focusout", onFocusOut);

		return () => {
			container.removeEventListener("focusout", onFocusOut);
		};
	}, [store]);

	React.useEffect(() => {
		function onOutsideClick(event: MouseEvent) {
			if (event.button === 2) {
				return;
			}

			if (
				dataGridRef.current &&
				!dataGridRef.current.contains(event.target as Node)
			) {
				const elements = document.elementsFromPoint(
					event.clientX,
					event.clientY
				);

				// Compensate for event.target bubbling up
				const isInsidePopover = elements.some((element) =>
					getIsInPopover(element)
				);

				if (!isInsidePopover) {
					blurCell();
					const currentState = store.getState();
					if (
						currentState.selectionState.selectedCells.size > 0 ||
						Object.keys(currentState.rowSelection).length > 0
					) {
						onSelectionClear();
					}
				}
			}
		}

		document.addEventListener("mousedown", onOutsideClick);
		return () => {
			document.removeEventListener("mousedown", onOutsideClick);
		};
	}, [store, blurCell, onSelectionClear]);

	React.useEffect(() => {
		function onSelectStart(event: Event) {
			event.preventDefault();
		}

		function onContextMenu(event: Event) {
			event.preventDefault();
		}

		function onCleanup() {
			document.removeEventListener("selectstart", onSelectStart);
			document.removeEventListener("contextmenu", onContextMenu);
			document.body.style.userSelect = "";
		}

		const onUnsubscribe = store.subscribe(() => {
			const currentState = store.getState();
			if (currentState.selectionState.isSelecting) {
				document.addEventListener("selectstart", onSelectStart);
				document.addEventListener("contextmenu", onContextMenu);
				document.body.style.userSelect = "none";
			} else {
				onCleanup();
			}
		});

		return () => {
			onCleanup();
			onUnsubscribe();
		};
	}, [store]);

	useIsomorphicLayoutEffect(() => {
		const rafId = requestAnimationFrame(() => {
			rowVirtualizer.measure();
		});
		return () => cancelAnimationFrame(rafId);
	}, [
		rowHeight,
		table.getState().columnFilters,
		table.getState().columnOrder,
		table.getState().columnPinning,
		table.getState().columnSizing,
		table.getState().columnVisibility,
		table.getState().expanded,
		table.getState().globalFilter,
		table.getState().grouping,
		table.getState().rowSelection,
		table.getState().sorting,
	]);

	// Calculate virtual values outside of child render to avoid flushSync issues
	const virtualTotalSize = rowVirtualizer.getTotalSize();
	const virtualItems = rowVirtualizer.getVirtualItems();
	const measureElement = rowVirtualizer.measureElement;

	return {
		measureElement,
		searchState,
		virtualItems,
		virtualTotalSize,
	};
}

type UseDataGridEffectsResult<TData> = ReturnType<
	typeof useDataGridEffects<TData>
>;

export { type UseDataGridEffectsResult, useDataGridEffects };
