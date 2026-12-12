"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type * as React from "react";
import { Drawer as DrawerPrimitive } from "vaul";

function Drawer({
	...props
}: React.ComponentProps<typeof DrawerPrimitive.Root>) {
	return <DrawerPrimitive.Root data-slot="drawer" {...props} />;
}

function DrawerTrigger({
	...props
}: React.ComponentProps<typeof DrawerPrimitive.Trigger>) {
	return <DrawerPrimitive.Trigger data-slot="drawer-trigger" {...props} />;
}

function DrawerPortal({
	...props
}: React.ComponentProps<typeof DrawerPrimitive.Portal>) {
	return <DrawerPrimitive.Portal data-slot="drawer-portal" {...props} />;
}

function DrawerClose({
	...props
}: React.ComponentProps<typeof DrawerPrimitive.Close>) {
	return <DrawerPrimitive.Close data-slot="drawer-close" {...props} />;
}

function DrawerOverlay({
	className,
	...props
}: React.ComponentProps<typeof DrawerPrimitive.Overlay>) {
	return (
		<DrawerPrimitive.Overlay
			className={cn(
				"data-open:fade-in-0 data-closed:fade-out-0 fixed inset-0 z-50 bg-black/30 data-closed:animate-out data-open:animate-in supports-backdrop-filter:backdrop-blur-sm",
				className
			)}
			data-slot="drawer-overlay"
			{...props}
		/>
	);
}

function DrawerContent({
	className,
	children,
	...props
}: React.ComponentProps<typeof DrawerPrimitive.Content>) {
	return (
		<DrawerPortal data-slot="drawer-portal">
			<DrawerOverlay />
			<DrawerPrimitive.Content
				className={cn(
					// A card that floats 8px from the screen's edges on phones and
					// 12px from sm up, clear of the home bar, with every corner
					// rounded; it slides that far further so it leaves the screen.
					// A bottom or top drawer is at most half the screen: put the
					// part that grows in DrawerBody, which scrolls on its own.
					"group/drawer-content fixed z-50 flex h-auto flex-col overflow-hidden bg-transparent p-2 text-sm [--initial-transform:calc(100%+1rem+env(safe-area-inset-bottom))] before:absolute before:inset-0 before:-z-10 before:rounded-4xl before:border before:border-border before:bg-popover before:shadow-xl data-[vaul-drawer-direction=bottom]:inset-x-2 data-[vaul-drawer-direction=top]:inset-x-2 data-[vaul-drawer-direction=left]:top-[calc(0.5rem+env(safe-area-inset-top))] data-[vaul-drawer-direction=right]:top-[calc(0.5rem+env(safe-area-inset-top))] data-[vaul-drawer-direction=top]:top-[calc(0.5rem+env(safe-area-inset-top))] data-[vaul-drawer-direction=right]:right-2 data-[vaul-drawer-direction=bottom]:bottom-[calc(0.5rem+env(safe-area-inset-bottom))] data-[vaul-drawer-direction=left]:bottom-[calc(0.5rem+env(safe-area-inset-bottom))] data-[vaul-drawer-direction=right]:bottom-[calc(0.5rem+env(safe-area-inset-bottom))] data-[vaul-drawer-direction=left]:left-2 data-[vaul-drawer-direction=bottom]:mt-24 data-[vaul-drawer-direction=top]:mb-24 data-[vaul-drawer-direction=bottom]:max-h-[50dvh] data-[vaul-drawer-direction=top]:max-h-[50dvh] data-[vaul-drawer-direction=left]:w-3/4 data-[vaul-drawer-direction=right]:w-3/4 sm:data-[vaul-drawer-direction=bottom]:inset-x-3 sm:data-[vaul-drawer-direction=top]:inset-x-3 sm:data-[vaul-drawer-direction=left]:top-[calc(0.75rem+env(safe-area-inset-top))] sm:data-[vaul-drawer-direction=right]:top-[calc(0.75rem+env(safe-area-inset-top))] sm:data-[vaul-drawer-direction=top]:top-[calc(0.75rem+env(safe-area-inset-top))] sm:data-[vaul-drawer-direction=right]:right-3 sm:data-[vaul-drawer-direction=bottom]:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:data-[vaul-drawer-direction=left]:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:data-[vaul-drawer-direction=right]:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:data-[vaul-drawer-direction=left]:left-3 data-[vaul-drawer-direction=left]:sm:max-w-sm data-[vaul-drawer-direction=right]:sm:max-w-sm",
					className
				)}
				data-slot="drawer-content"
				{...props}
			>
				<div className="mx-auto mt-4 hidden h-1.5 w-[100px] shrink-0 rounded-full bg-muted group-data-[vaul-drawer-direction=bottom]/drawer-content:block" />
				{children}
			</DrawerPrimitive.Content>
		</DrawerPortal>
	);
}

function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"flex shrink-0 flex-col gap-0.5 p-4 group-data-[vaul-drawer-direction=bottom]/drawer-content:text-center group-data-[vaul-drawer-direction=top]/drawer-content:text-center md:gap-1.5 md:text-left",
				className
			)}
			data-slot="drawer-header"
			{...props}
		/>
	);
}

/**
 * The part between header and footer. It scrolls inside the drawer, so the
 * handle, the header and the buttons stay in place.
 */
function DrawerBody({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"min-h-0 flex-1 overflow-y-auto overscroll-contain px-4",
				className
			)}
			data-slot="drawer-body"
			data-vaul-no-drag=""
			{...props}
		/>
	);
}

function DrawerFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			className={cn("mt-auto flex shrink-0 flex-col gap-2 p-4", className)}
			data-slot="drawer-footer"
			{...props}
		/>
	);
}

function DrawerTitle({
	className,
	...props
}: React.ComponentProps<typeof DrawerPrimitive.Title>) {
	return (
		<DrawerPrimitive.Title
			className={cn(
				"font-heading font-medium text-base text-foreground",
				className
			)}
			data-slot="drawer-title"
			{...props}
		/>
	);
}

function DrawerDescription({
	className,
	...props
}: React.ComponentProps<typeof DrawerPrimitive.Description>) {
	return (
		<DrawerPrimitive.Description
			className={cn("text-muted-foreground text-sm", className)}
			data-slot="drawer-description"
			{...props}
		/>
	);
}

export {
	Drawer,
	DrawerBody,
	DrawerClose,
	DrawerContent,
	DrawerDescription,
	DrawerFooter,
	DrawerHeader,
	DrawerOverlay,
	DrawerPortal,
	DrawerTitle,
	DrawerTrigger,
};
