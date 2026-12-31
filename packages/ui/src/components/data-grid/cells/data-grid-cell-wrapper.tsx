"use client";

import { useComposedRefs } from "@updatenight/ui/lib/compose-refs";
import { getCellKey } from "@updatenight/ui/lib/data-grid/cell-key";
import { isPrintableKey } from "@updatenight/ui/lib/data-grid/dom";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
import { cn } from "@updatenight/ui/lib/utils";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

interface DataGridCellWrapperProps<TData>
	extends DataGridCellProps<TData>,
		React.ComponentProps<"div"> {}

/**
 * The cell shell every cell variant renders into: registers the cell element,
 * forwards mouse events to the grid, starts editing on click, F2, Enter, Space
 * or a typed key, and draws focus, selection and search highlight.
 */
export function DataGridCellWrapper<TData>({
	// The cell is not a DOM attribute; it is taken out so it does not reach the div.
	cell: _cell,
	tableMeta,
	rowIndex,
	columnId,
	isEditing,
	isFocused,
	isSelected,
	isSearchMatch,
	isActiveSearchMatch,
	readOnly,
	rowHeight,
	className,
	onClick: onClickProp,
	onKeyDown: onKeyDownProp,
	ref,
	...props
}: DataGridCellWrapperProps<TData>) {
	const cellMapRef = tableMeta?.cellMapRef;

	const onCellChange = React.useCallback(
		(node: HTMLDivElement | null) => {
			if (!cellMapRef) {
				return;
			}

			const cellKey = getCellKey(rowIndex, columnId);

			if (node) {
				cellMapRef.current.set(cellKey, node);
			} else {
				cellMapRef.current.delete(cellKey);
			}
		},
		[rowIndex, columnId, cellMapRef]
	);

	const composedRef = useComposedRefs(ref, onCellChange);

	const onClick = React.useCallback(
		(event: React.MouseEvent<HTMLDivElement>) => {
			if (!isEditing) {
				event.preventDefault();
				onClickProp?.(event);
				if (isFocused && !readOnly) {
					tableMeta?.onCellEditingStart?.(rowIndex, columnId);
				} else {
					tableMeta?.onCellClick?.(rowIndex, columnId, event);
				}
			}
		},
		[tableMeta, rowIndex, columnId, isEditing, isFocused, readOnly, onClickProp]
	);

	const onContextMenu = React.useCallback(
		(event: React.MouseEvent) => {
			if (!isEditing) {
				tableMeta?.onCellContextMenu?.(rowIndex, columnId, event);
			}
		},
		[tableMeta, rowIndex, columnId, isEditing]
	);

	const onDoubleClick = React.useCallback(
		(event: React.MouseEvent) => {
			if (!isEditing) {
				event.preventDefault();
				tableMeta?.onCellDoubleClick?.(rowIndex, columnId);
			}
		},
		[tableMeta, rowIndex, columnId, isEditing]
	);

	const onKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			onKeyDownProp?.(event);

			if (event.defaultPrevented) {
				return;
			}

			if (
				event.key === "ArrowUp" ||
				event.key === "ArrowDown" ||
				event.key === "ArrowLeft" ||
				event.key === "ArrowRight" ||
				event.key === "Home" ||
				event.key === "End" ||
				event.key === "PageUp" ||
				event.key === "PageDown" ||
				event.key === "Tab"
			) {
				return;
			}

			if (isFocused && !isEditing && !readOnly) {
				if (event.key === "F2" || event.key === "Enter") {
					event.preventDefault();
					event.stopPropagation();
					tableMeta?.onCellEditingStart?.(rowIndex, columnId);
					return;
				}

				if (event.key === " ") {
					event.preventDefault();
					event.stopPropagation();
					tableMeta?.onCellEditingStart?.(rowIndex, columnId);
					return;
				}

				if (isPrintableKey(event)) {
					event.preventDefault();
					event.stopPropagation();
					tableMeta?.onCellEditingStart?.(rowIndex, columnId);
				}
			}
		},
		[
			onKeyDownProp,
			isFocused,
			isEditing,
			readOnly,
			tableMeta,
			rowIndex,
			columnId,
		]
	);

	const onMouseDown = React.useCallback(
		(event: React.MouseEvent) => {
			if (!isEditing) {
				tableMeta?.onCellMouseDown?.(rowIndex, columnId, event);
			}
		},
		[tableMeta, rowIndex, columnId, isEditing]
	);

	const onMouseEnter = React.useCallback(() => {
		if (!isEditing) {
			tableMeta?.onCellMouseEnter?.(rowIndex, columnId);
		}
	}, [tableMeta, rowIndex, columnId, isEditing]);

	const onMouseUp = React.useCallback(() => {
		if (!isEditing) {
			tableMeta?.onCellMouseUp?.();
		}
	}, [tableMeta, isEditing]);

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: see the next line
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: the role is on the gridcell around it; a role here would hide the links and checkboxes inside
		<div
			data-editing={isEditing ? "" : undefined}
			data-focused={isFocused ? "" : undefined}
			data-selected={isSelected ? "" : undefined}
			data-slot="grid-cell-wrapper"
			tabIndex={isFocused && !isEditing ? 0 : -1}
			{...props}
			className={cn(
				"size-full px-2 py-1.5 text-start text-sm outline-none has-data-[slot=checkbox]:pt-2.5",
				{
					"ring-1 ring-ring ring-inset": isFocused,
					"bg-primary/10 dark:bg-primary/15":
						isSearchMatch && !isActiveSearchMatch,
					"bg-orange-200 dark:bg-orange-900/50": isActiveSearchMatch,
					"bg-primary/10": isSelected && !isEditing,
					"cursor-default": !isEditing,
					"**:data-[slot=grid-cell-content]:line-clamp-1":
						!isEditing && rowHeight === "short",
					"**:data-[slot=grid-cell-content]:line-clamp-2":
						!isEditing && rowHeight === "medium",
					"**:data-[slot=grid-cell-content]:line-clamp-3":
						!isEditing && rowHeight === "tall",
					"**:data-[slot=grid-cell-content]:line-clamp-4":
						!isEditing && rowHeight === "extra-tall",
				},
				className
			)}
			onClick={onClick}
			onContextMenu={onContextMenu}
			onDoubleClick={onDoubleClick}
			onKeyDown={onKeyDown}
			onMouseDown={onMouseDown}
			onMouseEnter={onMouseEnter}
			onMouseUp={onMouseUp}
			ref={composedRef}
		/>
	);
}
