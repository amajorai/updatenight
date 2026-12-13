"use client";

import {
	PopoverDrawer,
	PopoverDrawerAnchor,
	PopoverDrawerContent,
} from "@updatenight/ui/components/popover-drawer";
import { cn } from "@updatenight/ui/lib/utils";
import type * as React from "react";

/** Offset that lays an editor popover over its cell instead of below it. */
export function getCellEditorSideOffset(
	containerRef: React.RefObject<HTMLElement | null>
): number {
	return -(containerRef.current?.clientHeight ?? 0);
}

interface CellEditorPopoverProps
	extends Omit<
		React.ComponentProps<typeof PopoverDrawerContent>,
		"sideOffset"
	> {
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
		<PopoverDrawer onOpenChange={onOpenChange} open={open}>
			<PopoverDrawerAnchor render={<div className="absolute inset-0" />} />
			<PopoverDrawerContent
				align="start"
				className={cn("rounded-none p-0", className)}
				data-grid-cell-editor=""
				sideOffset={getCellEditorSideOffset(containerRef)}
				{...contentProps}
			>
				{children}
			</PopoverDrawerContent>
		</PopoverDrawer>
	);
}
