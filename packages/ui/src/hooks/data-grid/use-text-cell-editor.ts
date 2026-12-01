"use client";

import {
	useCellDraft,
	useCellEditing,
	useEditingStart,
} from "@updatenight/ui/hooks/data-grid/use-cell-editing";
import { placeCaretAtEnd } from "@updatenight/ui/lib/data-grid/dom";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

/**
 * Inline contentEditable text editing (short text and URL cells). The edited
 * text is read from the DOM when saving, so a fast Enter or blur never saves a
 * stale render. `parse` turns the text into the stored value.
 */
export function useTextCellEditor<TData>(
	props: DataGridCellProps<TData>,
	parse: (text: string) => unknown
) {
	const { cell, isEditing } = props;
	const initialValue = cell.getValue() as string | null | undefined;
	const editorRef = React.useRef<HTMLDivElement>(null);

	const [value, setValue] = useCellDraft(
		initialValue,
		(source) => source ?? "",
		(source) => {
			if (editorRef.current && !isEditing) {
				editorRef.current.textContent = source ?? "";
			}
		}
	);

	const { commit, onWrapperKeyDown } = useCellEditing(props, {
		commitOnEnter: true,
		initialValue,
		readDraft: () => parse(editorRef.current?.textContent ?? ""),
		onCancel: () => {
			setValue(initialValue ?? "");
			editorRef.current?.blur();
		},
		onTypeToEdit: (key) => {
			// Pre-fill the typed character once the cell shell turned editing on
			setValue(key);
			queueMicrotask(() => {
				const editor = editorRef.current;
				if (editor && editor.contentEditable === "true") {
					editor.textContent = key;
					placeCaretAtEnd(editor);
				}
			});
		},
	});

	useEditingStart(isEditing, () => {
		const editor = editorRef.current;
		if (!editor) {
			return;
		}
		editor.focus();
		if (!editor.textContent && value) {
			editor.textContent = value;
		}
		if (editor.textContent) {
			placeCaretAtEnd(editor);
		}
	});

	const onBlur = React.useCallback(() => commit(), [commit]);

	const onInput = React.useCallback(
		(event: React.FormEvent<HTMLDivElement>) => {
			setValue(event.currentTarget.textContent ?? "");
		},
		[setValue]
	);

	return {
		editorProps: { onBlur, onInput, ref: editorRef },
		onWrapperKeyDown,
		value,
	};
}

export type TextCellEditor = ReturnType<typeof useTextCellEditor>;
