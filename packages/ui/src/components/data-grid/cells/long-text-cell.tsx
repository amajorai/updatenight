"use client";

import { getCellEditorSideOffset } from "@updatenight/ui/components/data-grid/cells/cell-editor-popover";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import {
	PopoverDrawer,
	PopoverDrawerAnchor,
	PopoverDrawerContent,
} from "@updatenight/ui/components/popover-drawer";
import { Textarea } from "@updatenight/ui/components/textarea";
import {
	getTabDirection,
	useCellDraft,
	useCellEditing,
	useEditingStart,
} from "@updatenight/ui/hooks/data-grid/use-cell-editing";
import { useDebouncedCallback } from "@updatenight/ui/hooks/use-debounced-callback";
import { getDataGridColumnLabel } from "@updatenight/ui/lib/data-grid/column-label";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

export function LongTextCell<TData>(props: DataGridCellProps<TData>) {
	const { cell, isEditing } = props;
	const initialValue = cell.getValue() as string;
	const [value, setValue] = useCellDraft(
		initialValue,
		(source) => source ?? ""
	);
	const textareaRef = React.useRef<HTMLTextAreaElement>(null);
	const containerRef = React.useRef<HTMLDivElement>(null);
	const pendingCharRef = React.useRef<string | null>(null);

	// The textarea handles Enter, Tab and Escape; closing the popover saves.
	const { commit, onOpenChange, onWrapperKeyDown, saveValue, stopEditing } =
		useCellEditing(props, {
			editorHandlesKeys: true,
			initialValue,
			readDraft: () => value,
			// Store the character to be inserted after the textarea focuses,
			// so it is part of the textarea's undo history
			onTypeToEdit: (key) => {
				pendingCharRef.current = key;
			},
		});

	// Typing saves after a pause, so a long edit is not lost on a crash
	const debouncedSave = useDebouncedCallback(saveValue, 300);

	const onCancel = React.useCallback(() => {
		// Restore the original value, also over the debounced saves
		setValue(initialValue ?? "");
		saveValue(initialValue);
		stopEditing();
	}, [initialValue, setValue, saveValue, stopEditing]);

	useEditingStart(isEditing, () => {
		requestAnimationFrame(() => {
			const textarea = textareaRef.current;
			if (!textarea) {
				return;
			}
			textarea.focus();
			const length = textarea.value.length;
			textarea.setSelectionRange(length, length);
			const char = pendingCharRef.current;
			if (!char) {
				textarea.scrollTop = textarea.scrollHeight;
				return;
			}
			pendingCharRef.current = null;
			requestAnimationFrame(() => {
				if (
					textareaRef.current &&
					document.activeElement === textareaRef.current
				) {
					document.execCommand("insertText", false, char);
					textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
				}
			});
		});
	});

	const onBlur = React.useCallback(() => commit(), [commit]);

	const onChange = React.useCallback(
		(event: React.ChangeEvent<HTMLTextAreaElement>) => {
			const newValue = event.target.value;
			setValue(newValue);
			debouncedSave(newValue);
		},
		[setValue, debouncedSave]
	);

	const onKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLTextAreaElement>) => {
			if (event.key === "Escape") {
				event.preventDefault();
				onCancel();
			} else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
				event.preventDefault();
				commit();
			} else if (event.key === "Tab") {
				event.preventDefault();
				commit({ direction: getTabDirection(event) });
				return;
			}
			// Stop propagation to prevent grid navigation
			event.stopPropagation();
		},
		[onCancel, commit]
	);

	return (
		<PopoverDrawer onOpenChange={onOpenChange} open={isEditing}>
			<PopoverDrawerAnchor
				render={
					<DataGridCellWrapper
						{...props}
						onKeyDown={onWrapperKeyDown}
						ref={containerRef}
					/>
				}
			>
				<span data-slot="grid-cell-content">{value}</span>
			</PopoverDrawerAnchor>
			<PopoverDrawerContent
				align="start"
				className="w-[400px] rounded-none p-0"
				data-grid-cell-editor=""
				side="bottom"
				sideOffset={getCellEditorSideOffset(containerRef)}
			>
				<Textarea
					aria-label={getDataGridColumnLabel(props.cell.column)}
					className="max-h-[300px] min-h-[150px] resize-none overflow-y-auto rounded-none border-0 shadow-none focus-visible:ring-1 focus-visible:ring-ring"
					onBlur={onBlur}
					onChange={onChange}
					onKeyDown={onKeyDown}
					placeholder="Enter text..."
					ref={textareaRef}
					value={value}
				/>
			</PopoverDrawerContent>
		</PopoverDrawer>
	);
}
