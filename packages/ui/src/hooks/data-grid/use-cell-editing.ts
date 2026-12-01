"use client";

import { useAsRef } from "@updatenight/ui/hooks/use-as-ref";
import { getCellKey } from "@updatenight/ui/lib/data-grid/cell-key";
import { isPrintableKey } from "@updatenight/ui/lib/data-grid/dom";
import type {
	DataGridCellProps,
	NavigationDirection,
} from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

type CellEditingTarget<TData> = Pick<
	DataGridCellProps<TData>,
	"columnId" | "isEditing" | "isFocused" | "readOnly" | "rowIndex" | "tableMeta"
>;

export interface CellEditingStopOptions {
	direction?: NavigationDirection;
	moveToNextRow?: boolean;
}

export interface CellEditingOptions {
	/** Enter while editing saves and moves to the next row (inline editors). */
	commitOnEnter?: boolean;
	/** The editor handles Enter, Tab and Escape itself; the cell shell only starts editing. */
	editorHandlesKeys?: boolean;
	/** The stored value, to save the draft only when it changed. */
	initialValue?: unknown;
	/** Backspace on the focused cell before editing starts. */
	onBackspace?: () => void;
	/** Escape while editing: put the draft back (and close or blur the editor). */
	onCancel?: () => void;
	/** Any other key while editing. */
	onEditingKeyDown?: (event: React.KeyboardEvent<HTMLDivElement>) => void;
	/** A printable key on the focused cell, just before the cell shell starts editing. */
	onTypeToEdit?: (key: string) => void;
	/** The draft as a stored value; when set, every commit saves it if it changed. */
	readDraft?: () => unknown;
}

export function getTabDirection(event: {
	shiftKey: boolean;
}): NavigationDirection {
	return event.shiftKey ? "left" : "right";
}

/**
 * The editing model shared by every cell variant: saving a value, starting and
 * stopping editing, the editor popover's open state, and the keys of the cell
 * shell (Escape cancels, Tab saves and moves sideways, Enter saves and moves
 * down for inline editors, typing starts editing).
 */
export function useCellEditing<TData>(
	target: CellEditingTarget<TData>,
	options: CellEditingOptions = {}
) {
	const latest = useAsRef({ ...target, ...options });

	const saveValue = React.useCallback(
		(value: unknown) => {
			const { columnId, readOnly, rowIndex, tableMeta } = latest.current;
			if (!readOnly) {
				tableMeta?.onDataUpdate?.({ rowIndex, columnId, value });
			}
		},
		[latest]
	);

	const startEditing = React.useCallback(() => {
		const { columnId, readOnly, rowIndex, tableMeta } = latest.current;
		if (!readOnly) {
			tableMeta?.onCellEditingStart?.(rowIndex, columnId);
		}
	}, [latest]);

	const stopEditing = React.useCallback(
		(stopOptions?: CellEditingStopOptions) => {
			latest.current.tableMeta?.onCellEditingStop?.(stopOptions);
		},
		[latest]
	);

	/** Saves the draft when it changed, then stops editing. */
	const commit = React.useCallback(
		(stopOptions?: CellEditingStopOptions) => {
			const { initialValue, readDraft } = latest.current;
			if (readDraft) {
				const draft = readDraft();
				if (draft !== initialValue) {
					saveValue(draft);
				}
			}
			stopEditing(stopOptions);
		},
		[latest, saveValue, stopEditing]
	);

	const onOpenChange = React.useCallback(
		(open: boolean) => {
			if (open && !latest.current.readOnly) {
				startEditing();
			} else {
				commit();
			}
		},
		[latest, startEditing, commit]
	);

	const onWrapperKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			const {
				commitOnEnter,
				editorHandlesKeys,
				isEditing,
				isFocused,
				onBackspace,
				onCancel,
				onEditingKeyDown,
				onTypeToEdit,
				readOnly,
			} = latest.current;

			if (isEditing) {
				if (editorHandlesKeys) {
					return;
				}
				if (event.key === "Escape") {
					event.preventDefault();
					onCancel?.();
				} else if (event.key === "Tab") {
					event.preventDefault();
					commit({ direction: getTabDirection(event) });
				} else if (event.key === "Enter" && commitOnEnter) {
					event.preventDefault();
					commit({ moveToNextRow: true });
				} else {
					onEditingKeyDown?.(event);
				}
				return;
			}

			if (!isFocused || readOnly) {
				return;
			}
			if (event.key === "Backspace") {
				onBackspace?.();
			} else if (isPrintableKey(event)) {
				onTypeToEdit?.(event.key);
			}
		},
		[latest, commit]
	);

	return {
		commit,
		onOpenChange,
		onWrapperKeyDown,
		saveValue,
		startEditing,
		stopEditing,
	};
}

/**
 * Local draft of a cell value that follows the stored value: when the stored
 * value changes (paste, undo, another editor), the draft is reset to it during
 * render, and `onSourceChange` runs for side effects such as syncing the DOM
 * or freeing what the replaced draft held.
 */
export function useCellDraft<TSource, TDraft>(
	source: TSource,
	toDraft: (source: TSource) => TDraft,
	onSourceChange?: (source: TSource, replacedDraft: TDraft) => void
) {
	const [draft, setDraft] = React.useState(() => toDraft(source));
	const prevSourceRef = React.useRef(source);

	if (source !== prevSourceRef.current) {
		prevSourceRef.current = source;
		setDraft(toDraft(source));
		onSourceChange?.(source, draft);
	}

	return [draft, setDraft] as const;
}

/** Runs `onStart` after the cell enters editing (focus the editor and so on). */
export function useEditingStart(isEditing: boolean, onStart: () => void) {
	const onStartRef = useAsRef(onStart);

	React.useEffect(() => {
		if (isEditing) {
			onStartRef.current();
		}
	}, [isEditing, onStartRef]);
}

/**
 * Calls `onNewSession` during render whenever an editing session on this cell
 * starts or ends, or the cell moves to another position, so editor-only state
 * (search text, an error message) never outlives the editor that showed it.
 */
export function useEditingSession(
	isEditing: boolean,
	rowIndex: number,
	columnId: string,
	onNewSession: () => void
) {
	const sessionKey = isEditing ? getCellKey(rowIndex, columnId) : null;
	const prevSessionKeyRef = React.useRef(sessionKey);

	if (prevSessionKeyRef.current !== sessionKey) {
		prevSessionKeyRef.current = sessionKey;
		onNewSession();
	}
}
