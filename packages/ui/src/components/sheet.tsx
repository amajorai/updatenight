"use client";

import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { Button } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { XIcon } from "lucide-react";
import type * as React from "react";

function Sheet({ ...props }: SheetPrimitive.Root.Props) {
	return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
	return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
	return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
	return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
	return (
		<SheetPrimitive.Backdrop
			className={cn(
				"fixed inset-0 z-50 bg-black/30 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-sm",
				className
			)}
			data-slot="sheet-overlay"
			{...props}
		/>
	);
}

function SheetContent({
	className,
	children,
	side = "right",
	showCloseButton = true,
	...props
}: SheetPrimitive.Popup.Props & {
	side?: "top" | "right" | "bottom" | "left";
	showCloseButton?: boolean;
}) {
	// A bottom or top sheet is at most half the screen. Its header and close
	// button stay put; the part that grows goes in SheetBody, which scrolls.
	return (
		<SheetPortal>
			<SheetOverlay />
			<SheetPrimitive.Popup
				className={cn(
					"fixed z-50 flex h-auto flex-col rounded-3xl border bg-popover bg-clip-padding text-popover-foreground text-sm shadow-xl transition duration-200 ease-in-out data-[side=left]:data-ending-style:translate-x-[-2.5rem] data-[side=left]:data-starting-style:translate-x-[-2.5rem] data-[side=right]:data-ending-style:translate-x-[2.5rem] data-[side=right]:data-starting-style:translate-x-[2.5rem] data-[side=bottom]:data-ending-style:translate-y-[2.5rem] data-[side=bottom]:data-starting-style:translate-y-[2.5rem] data-[side=top]:data-ending-style:translate-y-[-2.5rem] data-[side=top]:data-starting-style:translate-y-[-2.5rem] data-[side=bottom]:inset-x-2 data-[side=top]:inset-x-2 data-[side=left]:top-[calc(0.5rem+env(safe-area-inset-top))] data-[side=right]:top-[calc(0.5rem+env(safe-area-inset-top))] data-[side=top]:top-[calc(0.5rem+env(safe-area-inset-top))] data-[side=right]:right-2 data-[side=bottom]:bottom-[calc(0.5rem+env(safe-area-inset-bottom))] data-[side=left]:bottom-[calc(0.5rem+env(safe-area-inset-bottom))] data-[side=right]:bottom-[calc(0.5rem+env(safe-area-inset-bottom))] data-[side=left]:left-2 data-[side=bottom]:max-h-[50dvh] data-[side=top]:max-h-[50dvh] data-[side=left]:w-3/4 data-[side=right]:w-3/4 data-[side=bottom]:overflow-hidden data-[side=top]:overflow-hidden data-ending-style:opacity-0 data-starting-style:opacity-0 sm:data-[side=bottom]:inset-x-3 sm:data-[side=top]:inset-x-3 sm:data-[side=left]:top-[calc(0.75rem+env(safe-area-inset-top))] sm:data-[side=right]:top-[calc(0.75rem+env(safe-area-inset-top))] sm:data-[side=top]:top-[calc(0.75rem+env(safe-area-inset-top))] sm:data-[side=right]:right-3 sm:data-[side=bottom]:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:data-[side=left]:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:data-[side=right]:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:data-[side=left]:left-3 data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm",
					className
				)}
				data-side={side}
				data-slot="sheet-content"
				{...props}
			>
				{children}
				{showCloseButton && (
					<SheetPrimitive.Close
						data-slot="sheet-close"
						render={
							<Button
								className="absolute top-4 right-4 bg-secondary"
								size="icon-sm"
								variant="ghost"
							/>
						}
					>
						<XIcon />
						<span className="sr-only">Close</span>
					</SheetPrimitive.Close>
				)}
			</SheetPrimitive.Popup>
		</SheetPortal>
	);
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			className={cn("flex shrink-0 flex-col gap-1.5 p-6", className)}
			data-slot="sheet-header"
			{...props}
		/>
	);
}

/** The part between header and footer; it scrolls inside the sheet. */
function SheetBody({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"min-h-0 flex-1 overflow-y-auto overscroll-contain",
				className
			)}
			data-slot="sheet-body"
			{...props}
		/>
	);
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			className={cn("mt-auto flex shrink-0 flex-col gap-2 p-6", className)}
			data-slot="sheet-footer"
			{...props}
		/>
	);
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
	return (
		<SheetPrimitive.Title
			className={cn(
				"font-heading font-medium text-base text-foreground",
				className
			)}
			data-slot="sheet-title"
			{...props}
		/>
	);
}

function SheetDescription({
	className,
	...props
}: SheetPrimitive.Description.Props) {
	return (
		<SheetPrimitive.Description
			className={cn("text-muted-foreground text-sm", className)}
			data-slot="sheet-description"
			{...props}
		/>
	);
}

export {
	Sheet,
	SheetBody,
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
};
