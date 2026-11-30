"use client";

import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
import { getUrlHref } from "@updatenight/ui/lib/data-grid/values";
import { cn } from "@updatenight/ui/lib/utils";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";
import { toast } from "sonner";

export function UrlCell<TData>({
	cell,
	tableMeta,
	rowIndex,
	columnId,
	rowHeight,
	isEditing,
	isFocused,
	isSelected,
	isSearchMatch,
	isActiveSearchMatch,
	readOnly,
}: DataGridCellProps<TData>) {
	const initialValue = cell.getValue() as string;
	const [value, setValue] = React.useState(initialValue ?? "");
	const cellRef = React.useRef<HTMLDivElement>(null);
	const containerRef = React.useRef<HTMLDivElement>(null);
	const prevIsEditingRef = React.useRef(false);

	const prevInitialValueRef = React.useRef(initialValue);
	if (initialValue !== prevInitialValueRef.current) {
		prevInitialValueRef.current = initialValue;
		setValue(initialValue ?? "");
		if (cellRef.current && !isEditing) {
			cellRef.current.textContent = initialValue ?? "";
		}
	}

	const onBlur = React.useCallback(() => {
		const currentValue = cellRef.current?.textContent?.trim() ?? "";

		if (!readOnly && currentValue !== initialValue) {
			tableMeta?.onDataUpdate?.({
				rowIndex,
				columnId,
				value: currentValue || null,
			});
		}
		tableMeta?.onCellEditingStop?.();
	}, [tableMeta, rowIndex, columnId, initialValue, readOnly]);

	const onInput = React.useCallback(
		(event: React.FormEvent<HTMLDivElement>) => {
			const currentValue = event.currentTarget.textContent ?? "";
			setValue(currentValue);
		},
		[]
	);

	const onWrapperKeyDown = React.useCallback(
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: text cell keyboard interaction handler
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (isEditing) {
				if (event.key === "Enter") {
					event.preventDefault();
					const currentValue = cellRef.current?.textContent?.trim() ?? "";
					if (!readOnly && currentValue !== initialValue) {
						tableMeta?.onDataUpdate?.({
							rowIndex,
							columnId,
							value: currentValue || null,
						});
					}
					tableMeta?.onCellEditingStop?.({ moveToNextRow: true });
				} else if (event.key === "Tab") {
					event.preventDefault();
					const currentValue = cellRef.current?.textContent?.trim() ?? "";
					if (!readOnly && currentValue !== initialValue) {
						tableMeta?.onDataUpdate?.({
							rowIndex,
							columnId,
							value: currentValue || null,
						});
					}
					tableMeta?.onCellEditingStop?.({
						direction: event.shiftKey ? "left" : "right",
					});
				} else if (event.key === "Escape") {
					event.preventDefault();
					setValue(initialValue ?? "");
					cellRef.current?.blur();
				}
			} else if (
				isFocused &&
				!readOnly &&
				event.key.length === 1 &&
				!event.ctrlKey &&
				!event.metaKey
			) {
				// Handle typing to pre-fill the value when editing starts
				setValue(event.key);

				queueMicrotask(() => {
					if (cellRef.current && cellRef.current.contentEditable === "true") {
						cellRef.current.textContent = event.key;
						const range = document.createRange();
						const selection = window.getSelection();
						range.selectNodeContents(cellRef.current);
						range.collapse(false);
						selection?.removeAllRanges();
						selection?.addRange(range);
					}
				});
			}
		},
		[
			isEditing,
			isFocused,
			initialValue,
			tableMeta,
			rowIndex,
			columnId,
			readOnly,
		]
	);

	const onLinkClick = React.useCallback(
		(event: React.MouseEvent<HTMLAnchorElement>) => {
			if (isEditing) {
				event.preventDefault();
				return;
			}

			// Check if URL was rejected due to dangerous protocol
			const href = getUrlHref(value);
			if (!href) {
				event.preventDefault();
				toast.error("Invalid URL", {
					description:
						"URL contains a dangerous protocol (javascript:, data:, vbscript:, or file:)",
				});
				return;
			}

			// Stop propagation to prevent grid from interfering with link navigation
			event.stopPropagation();
		},
		[isEditing, value]
	);

	React.useEffect(() => {
		const wasEditing = prevIsEditingRef.current;
		prevIsEditingRef.current = isEditing;

		if (isEditing && !wasEditing && cellRef.current) {
			cellRef.current.focus();

			if (!cellRef.current.textContent && value) {
				cellRef.current.textContent = value;
			}

			if (cellRef.current.textContent) {
				const range = document.createRange();
				const selection = window.getSelection();
				range.selectNodeContents(cellRef.current);
				range.collapse(false);
				selection?.removeAllRanges();
				selection?.addRange(range);
			}
		}
	}, [isEditing, value]);

	const displayValue = isEditing ? "" : (value ?? "");
	const urlHref = displayValue ? getUrlHref(displayValue) : "";
	const isDangerousUrl = displayValue && !urlHref;

	return (
		<DataGridCellWrapper<TData>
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
		>
			{!isEditing && displayValue ? (
				<div
					className="size-full overflow-hidden"
					data-slot="grid-cell-content"
				>
					<a
						className="truncate text-primary underline decoration-primary/30 underline-offset-2 hover:decoration-primary/60 data-invalid:cursor-not-allowed data-focused:text-foreground data-invalid:text-destructive data-focused:decoration-foreground/50 data-invalid:decoration-destructive/50 data-focused:hover:decoration-foreground/70 data-invalid:hover:decoration-destructive/70"
						data-focused={isFocused && !isDangerousUrl ? "" : undefined}
						data-invalid={isDangerousUrl ? "" : undefined}
						href={urlHref}
						onClick={onLinkClick}
						rel="noopener noreferrer"
						target="_blank"
					>
						{displayValue}
					</a>
				</div>
			) : (
				// biome-ignore lint/a11y/useSemanticElements: contenteditable div requires role="textbox" for ARIA; <input> does not support rich text editing
				<div
					className={cn("size-full overflow-hidden outline-none", {
						"whitespace-nowrap **:inline **:whitespace-nowrap [&_br]:hidden":
							isEditing,
					})}
					contentEditable={isEditing}
					data-slot="grid-cell-content"
					onBlur={onBlur}
					onInput={onInput}
					ref={cellRef}
					role="textbox"
					suppressContentEditableWarning
					tabIndex={-1}
				>
					{displayValue}
				</div>
			)}
		</DataGridCellWrapper>
	);
}
