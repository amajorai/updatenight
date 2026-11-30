"use client";

import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "@updatenight/ui/components/popover";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useDebouncedCallback } from "@updatenight/ui/hooks/use-debounced-callback";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

export function LongTextCell<TData>({
	cell,
	tableMeta,
	rowIndex,
	columnId,
	rowHeight,
	isFocused,
	isEditing,
	isSelected,
	isSearchMatch,
	isActiveSearchMatch,
	readOnly,
}: DataGridCellProps<TData>) {
	const initialValue = cell.getValue() as string;
	const [value, setValue] = React.useState(initialValue ?? "");
	const textareaRef = React.useRef<HTMLTextAreaElement>(null);
	const containerRef = React.useRef<HTMLDivElement>(null);
	const pendingCharRef = React.useRef<string | null>(null);
	const sideOffset = -(containerRef.current?.clientHeight ?? 0);

	const prevInitialValueRef = React.useRef(initialValue);
	if (initialValue !== prevInitialValueRef.current) {
		prevInitialValueRef.current = initialValue;
		setValue(initialValue ?? "");
	}

	const debouncedSave = useDebouncedCallback((newValue: string) => {
		if (!readOnly) {
			tableMeta?.onDataUpdate?.({ rowIndex, columnId, value: newValue });
		}
	}, 300);

	const onSave = React.useCallback(() => {
		// Immediately save any pending changes and close the popover
		if (!readOnly && value !== initialValue) {
			tableMeta?.onDataUpdate?.({ rowIndex, columnId, value });
		}
		tableMeta?.onCellEditingStop?.();
	}, [tableMeta, value, initialValue, rowIndex, columnId, readOnly]);

	const onCancel = React.useCallback(() => {
		// Restore the original value
		setValue(initialValue ?? "");
		if (!readOnly) {
			tableMeta?.onDataUpdate?.({ rowIndex, columnId, value: initialValue });
		}
		tableMeta?.onCellEditingStop?.();
	}, [tableMeta, initialValue, rowIndex, columnId, readOnly]);

	const onOpenChange = React.useCallback(
		(open: boolean) => {
			if (open && !readOnly) {
				tableMeta?.onCellEditingStart?.(rowIndex, columnId);
			} else {
				// Immediately save any pending changes when closing
				if (!readOnly && value !== initialValue) {
					tableMeta?.onDataUpdate?.({ rowIndex, columnId, value });
				}
				tableMeta?.onCellEditingStop?.();
			}
		},
		[tableMeta, value, initialValue, rowIndex, columnId, readOnly]
	);

	React.useEffect(() => {
		if (!isEditing) {
			return;
		}
		requestAnimationFrame(() => {
			if (textareaRef.current) {
				textareaRef.current.focus();
				const length = textareaRef.current.value.length;
				textareaRef.current.setSelectionRange(length, length);
				if (pendingCharRef.current) {
					const char = pendingCharRef.current;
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
				} else {
					textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
				}
			}
		});
	}, [isEditing]);

	const onWrapperKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (
				isFocused &&
				!isEditing &&
				!readOnly &&
				event.key.length === 1 &&
				!event.ctrlKey &&
				!event.metaKey
			) {
				// Store the character to be inserted after textarea focuses
				// This ensures it's part of the textarea's undo history
				pendingCharRef.current = event.key;
			}
		},
		[isFocused, isEditing, readOnly]
	);

	const onBlur = React.useCallback(() => {
		// Immediately save any pending changes on blur
		if (!readOnly && value !== initialValue) {
			tableMeta?.onDataUpdate?.({ rowIndex, columnId, value });
		}
		tableMeta?.onCellEditingStop?.();
	}, [tableMeta, value, initialValue, rowIndex, columnId, readOnly]);

	const onChange = React.useCallback(
		(event: React.ChangeEvent<HTMLTextAreaElement>) => {
			const newValue = event.target.value;
			setValue(newValue);
			debouncedSave(newValue);
		},
		[debouncedSave]
	);

	const onKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLTextAreaElement>) => {
			if (event.key === "Escape") {
				event.preventDefault();
				onCancel();
			} else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
				event.preventDefault();
				onSave();
			} else if (event.key === "Tab") {
				event.preventDefault();
				// Save any pending changes
				if (value !== initialValue) {
					tableMeta?.onDataUpdate?.({ rowIndex, columnId, value });
				}
				tableMeta?.onCellEditingStop?.({
					direction: event.shiftKey ? "left" : "right",
				});
				return;
			}
			// Stop propagation to prevent grid navigation
			event.stopPropagation();
		},
		[onSave, onCancel, value, initialValue, tableMeta, rowIndex, columnId]
	);

	return (
		<Popover onOpenChange={onOpenChange} open={isEditing}>
			<PopoverAnchor
				render={
					<DataGridCellWrapper
						cell={cell}
						columnId={columnId}
						isActiveSearchMatch={isActiveSearchMatch}
						isEditing={isEditing}
						isFocused={isFocused}
						isSearchMatch={isSearchMatch}
						isSelected={isSelected}
						onKeyDown={onWrapperKeyDown}
						readOnly={readOnly}
						ref={containerRef}
						rowHeight={rowHeight}
						rowIndex={rowIndex}
						tableMeta={tableMeta}
					/>
				}
			>
				<span data-slot="grid-cell-content">{value}</span>
			</PopoverAnchor>
			<PopoverContent
				align="start"
				className="w-[400px] rounded-none p-0"
				data-grid-cell-editor=""
				side="bottom"
				sideOffset={sideOffset}
			>
				<Textarea
					className="max-h-[300px] min-h-[150px] resize-none overflow-y-auto rounded-none border-0 shadow-none focus-visible:ring-1 focus-visible:ring-ring"
					onBlur={onBlur}
					onChange={onChange}
					onKeyDown={onKeyDown}
					placeholder="Enter text..."
					ref={textareaRef}
					value={value}
				/>
			</PopoverContent>
		</Popover>
	);
}
