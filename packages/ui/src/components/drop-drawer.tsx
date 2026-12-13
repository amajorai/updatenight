"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import type { Menu as MenuPrimitive } from "@base-ui/react/menu";
import {
	type DrawerMenu,
	DrawerMenuContext,
	type Page,
	PHONE_ROW,
	pickData,
	useDrawerMenu,
} from "@updatenight/ui/components/drop-drawer-shared";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { PhoneDrawerContent } from "@updatenight/ui/components/phone-drawer";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronLeftIcon } from "lucide-react";
import { type ComponentProps, useCallback, useMemo, useState } from "react";

/**
 * DropDrawer: one menu that is a dropdown from 640px up and a bottom drawer
 * on phones, with the same parts as DropdownMenu (DropdownMenuItem becomes
 * DropDrawerItem, and so on). A submenu becomes a page of the drawer, with a
 * back row to the page it came from.
 *
 * On phones the rows are full-width tap targets, the drawer is at most half
 * the screen and its rows scroll inside it.
 */

type DropDrawerProps = Omit<MenuPrimitive.Root.Props, "onOpenChange"> & {
	onOpenChange?: (open: boolean) => void;
};

function DropDrawer({
	children,
	defaultOpen = false,
	onOpenChange,
	open: openProp,
	...props
}: DropDrawerProps) {
	const phone = useIsPhone();
	// Held here, so an open menu stays open when the window crosses 640px.
	const [ownOpen, setOwnOpen] = useState(defaultOpen);
	const open = openProp ?? ownOpen;
	const [path, setPath] = useState<Page[]>([]);
	const change = useCallback(
		(next: boolean) => {
			setOwnOpen(next);
			if (!next) {
				setPath([]);
			}
			onOpenChange?.(next);
		},
		[onOpenChange]
	);
	const menu = useMemo<DrawerMenu>(
		() => ({
			close: () => change(false),
			page: path.at(-1)?.id ?? "",
			path,
			pop: () => setPath((pages) => pages.slice(0, -1)),
			push: (page) => setPath((pages) => [...pages, page]),
		}),
		[change, path]
	);
	if (!phone) {
		return (
			<DropdownMenu
				{...props}
				onOpenChange={(next) => change(next)}
				open={open}
			>
				{children}
			</DropdownMenu>
		);
	}
	return (
		<DrawerMenuContext.Provider value={menu}>
			<DrawerPrimitive.Root onOpenChange={change} open={open}>
				{children}
			</DrawerPrimitive.Root>
		</DrawerMenuContext.Provider>
	);
}

function DropDrawerTrigger({
	closeDelay: _closeDelay,
	delay: _delay,
	handle: _handle,
	openOnHover: _openOnHover,
	payload: _payload,
	...props
}: ComponentProps<typeof DropdownMenuTrigger>) {
	const menu = useDrawerMenu();
	if (!menu) {
		return (
			<DropdownMenuTrigger
				closeDelay={_closeDelay}
				delay={_delay}
				handle={_handle}
				openOnHover={_openOnHover}
				payload={_payload}
				{...props}
			/>
		);
	}
	return (
		<DrawerPrimitive.Trigger
			data-slot="drop-drawer-trigger"
			{...(props as ComponentProps<typeof DrawerPrimitive.Trigger>)}
		/>
	);
}

type DropDrawerContentProps = ComponentProps<typeof DropdownMenuContent> & {
	/** What a screen reader calls the phone drawer. */
	"aria-label"?: string;
};

function DropDrawerContent({
	align,
	alignOffset,
	children,
	className,
	side,
	sideOffset,
	...props
}: DropDrawerContentProps) {
	const menu = useDrawerMenu();
	if (!menu) {
		return (
			<DropdownMenuContent
				align={align}
				alignOffset={alignOffset}
				className={className}
				side={side}
				sideOffset={sideOffset}
				{...props}
			>
				{children}
			</DropdownMenuContent>
		);
	}
	const page = menu.path.at(-1);
	// The dropdown's width and padding are for the desktop menu only.
	return (
		<PhoneDrawerContent
			aria-describedby={props["aria-describedby"]}
			aria-label={props["aria-label"] ?? page?.label ?? "Menu"}
			className="gap-0.5 px-2 [&>:first-child]:mt-2! [&>:last-child]:mb-3!"
			{...pickData(props)}
		>
			{page && (
				<button
					className={cn(PHONE_ROW, "text-muted-foreground")}
					data-slot="drop-drawer-back"
					onClick={menu.pop}
					type="button"
				>
					<ChevronLeftIcon aria-hidden="true" />
					<span className="min-w-0 flex-1 truncate text-foreground">
						{page.label}
					</span>
				</button>
			)}
			{children}
		</PhoneDrawerContent>
	);
}

export {
	DropDrawerCheckboxItem,
	DropDrawerGroup,
	DropDrawerItem,
	DropDrawerLabel,
	DropDrawerRadioGroup,
	DropDrawerRadioItem,
	DropDrawerSeparator,
	DropDrawerShortcut,
	DropDrawerSub,
	DropDrawerSubContent,
	DropDrawerSubTrigger,
} from "@updatenight/ui/components/drop-drawer-items";
export { DropDrawer, DropDrawerContent, DropDrawerTrigger };
