"use client";

import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "@updatenight/ui/components/popover";
import { cn } from "@updatenight/ui/lib/utils";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

/** Offset that lays an editor popover over its cell instead of below it. */
export function getCellEditorSideOffset(
	containerRef: React.RefObject<HTMLElement | null>
): number {
	return -(containerRef.current?.clientHeight ?? 0);
}

interface CellEditorPopoverProps
	extends Omit<React.ComponentProps<typeof PopoverContent>, "sideOffset"> {
	containerRef: React.RefObject<HTMLElement | null>;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}

/** Editor popover anchored over the whole cell (multi-select and file cells). */
export function CellEditorPopover({
	children,
	className,
	containerRef,
	onOpenChange,
	open,
	...contentProps
}: CellEditorPopoverProps) {
	return (
		<Popover onOpenChange={onOpenChange} open={open}>
			<PopoverAnchor render={<div className="absolute inset-0" />} />
			<PopoverContent
				align="start"
				className={cn("rounded-none p-0", className)}
				data-grid-cell-editor=""
				sideOffset={getCellEditorSideOffset(containerRef)}
				{...contentProps}
			>
				{children}
			</PopoverContent>
		</Popover>
	);
}
