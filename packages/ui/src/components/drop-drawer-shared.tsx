"use client";

import { useRender } from "@base-ui/react/use-render";
import type { DropdownMenuItem } from "@updatenight/ui/components/dropdown-menu";
import { cn } from "@updatenight/ui/lib/utils";
import { CheckIcon } from "lucide-react";
import {
	type ComponentProps,
	createContext,
	type MouseEvent,
	type ReactNode,
	useContext,
} from "react";

/** What every DropDrawer part shares on phones (see drop-drawer.tsx). */

/** One page of the phone drawer: a submenu, by its id and trigger's text. */
export interface Page {
	id: string;
	label: string;
}

export interface DrawerMenu {
	close: () => void;
	/** Runs what waits for the drawer, once it has left the page. */
	gone: () => void;
	/** The page on show: "" for the top, else a submenu's id. */
	page: string;
	path: Page[];
	pop: () => void;
	push: (page: Page) => void;
}

/** Set on phones only, so every part knows to draw the drawer's version. */
export const DrawerMenuContext = createContext<DrawerMenu | null>(null);

/** The page the parts inside belong to: "" at the top, else a submenu id. */
export const LevelContext = createContext("");

/** The id of the submenu a SubTrigger and SubContent belong to. */
export const SubContext = createContext("");

export function useDrawerMenu() {
	return useContext(DrawerMenuContext);
}

/** Runs a function once the menu around it has fully closed. */
export type AfterMenuClose = (fn: () => void) => void;

const runNow: AfterMenuClose = (fn) => fn();

/** Set by DropDrawer; outside one, the function runs at once. */
export const AfterCloseContext = createContext<AfterMenuClose>(runNow);

/**
 * For a row that opens a dialog or a sheet: on phones the menu's drawer
 * slides away first, so the two never stack and focus is not pulled back to
 * the menu's trigger after the dialog took it. From 640px up it runs at once.
 */
export function useAfterMenuClose(): AfterMenuClose {
	return useContext(AfterCloseContext);
}

/** Whether a phone part is on the page on show now. */
export function useOnPage(): boolean {
	const menu = useDrawerMenu();
	const level = useContext(LevelContext);
	return menu === null || menu.page === level;
}

/** The data-* attributes of a part, which callers use to find it. */
export function pickData(props: object): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(props).filter(([key]) => key.startsWith("data-"))
	);
}

/** A row of the phone drawer: a full-width tap target. */
export const PHONE_ROW =
	"relative flex min-h-12 w-full shrink-0 cursor-pointer select-none items-center gap-3 rounded-2xl px-3 text-left font-medium text-[15px] text-foreground outline-none transition-colors hover:bg-foreground/5 focus-visible:bg-foreground/10 active:bg-foreground/10 aria-disabled:pointer-events-none aria-disabled:opacity-50 disabled:pointer-events-none disabled:opacity-50 [&_svg:not([class*='size-'])]:size-5 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg]:text-muted-foreground";

const PHONE_DESTRUCTIVE =
	"text-destructive [&_svg]:text-destructive! active:bg-destructive/10";

/** A className that is a plain string; Base UI also takes a state function. */
export function plainClass(className: unknown): string | undefined {
	return typeof className === "string" ? className : undefined;
}

/** The aria-* attributes of a part, such as its aria-label. */
export function pickAria(props: object): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(props).filter(([key]) => key.startsWith("aria-"))
	);
}

export type ItemProps = ComponentProps<typeof DropdownMenuItem> & {
	/**
	 * What the row opens once the menu has closed (a dialog or a sheet), so
	 * on phones it never opens on top of the closing drawer.
	 */
	afterClose?: () => void;
};

/**
 * A row that does something on tap and then closes the drawer, unless it
 * says `closeOnClick={false}`. It takes `render` like a menu item, so a
 * link row stays a link.
 */
export function PhoneRow({
	checked,
	children,
	className,
	closeOnClick,
	disabled,
	indicator,
	inset,
	onActivate,
	render,
	role,
	style,
	variant = "default",
	...rest
}: {
	checked?: boolean;
	children?: ReactNode;
	className?: unknown;
	closeOnClick: boolean;
	disabled?: boolean;
	/** Draw a check at the row's end while it is checked. */
	indicator?: boolean;
	inset?: boolean;
	onActivate?: (event: MouseEvent<HTMLElement>) => void;
	/** Like a menu item's render: the element the row is drawn as. */
	render?: unknown;
	role?: string;
	style?: unknown;
	variant?: "default" | "destructive";
	[key: string]: unknown;
}) {
	const menu = useDrawerMenu();
	const onPage = useOnPage();
	const element = useRender({
		defaultTagName: "button",
		props: {
			...rest,
			children,
			"aria-checked": checked,
			"aria-disabled": disabled || undefined,
			className: cn(
				PHONE_ROW,
				inset && "pl-11",
				checked !== undefined && indicator && "pr-11",
				variant === "destructive" && PHONE_DESTRUCTIVE,
				plainClass(className)
			),
			"data-checked": checked ? "" : undefined,
			"data-variant": variant,
			onClick: (event: MouseEvent<HTMLElement>) => {
				if (disabled) {
					event.preventDefault();
					return;
				}
				onActivate?.(event);
				if (closeOnClick) {
					menu?.close();
				}
			},
			role,
			style: typeof style === "object" ? style : undefined,
			type: render ? undefined : "button",
		},
		render: render as useRender.RenderProp | undefined,
	});
	if (!onPage) {
		return null;
	}
	if (checked !== undefined && indicator) {
		return (
			<div className="relative" data-slot="drop-drawer-check-row">
				{element}
				{checked && (
					<CheckIcon
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-foreground"
					/>
				)}
			</div>
		);
	}
	return element;
}
