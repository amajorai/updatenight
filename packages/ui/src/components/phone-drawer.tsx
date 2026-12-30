"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { Button } from "@updatenight/ui/components/button";
import { drawerShown } from "@updatenight/ui/lib/open-drawers";
import { cn } from "@updatenight/ui/lib/utils";
import {
	type ComponentProps,
	type CSSProperties,
	type ReactNode,
	type UIEvent,
	useEffect,
	useRef,
	useState,
} from "react";

/**
 * The phone drawer every overlay turns into below 640px: Credenza (dialogs
 * and sheets), DropDrawer (menus) and PopoverDrawer (popovers) all draw this
 * one card, so they look and move the same.
 *
 * It slides up from the bottom, is at most half the screen, and its content
 * scrolls inside it. It must sit inside a Base UI Drawer root.
 */

/** Below this, a shrunken visual viewport is browser chrome, not a keyboard. */
const KEYBOARD_MIN_INSET = 120;

const DRAWER_EASE = "ease-[cubic-bezier(0.32,0.72,0,1)]";

/**
 * The drawer's scrolling body. Its one column is the drawer's width
 * (minmax(0,1fr)), never the width of its widest child: a row that does not
 * fit (a strip of pills, a long link) scrolls or truncates inside the drawer
 * instead of pushing the whole body past the screen's edge.
 */
export const DRAWER_BODY =
	"grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-6 overflow-y-auto overscroll-contain px-5";

/** The card: never taller than half the screen. */
export const DRAWER_POPUP =
	"relative flex max-h-[min(100%,50dvh)] w-full flex-col overflow-hidden rounded-4xl bg-popover text-popover-foreground text-sm shadow-xl outline-none ring-1 ring-foreground/5 transition-transform duration-[450ms] will-change-transform data-swiping:select-none data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*400ms)] data-swiping:duration-0 dark:ring-foreground/10";

/**
 * Closed, the card sits past its own height and the gap under it, so it
 * fully leaves the screen. Open, it follows the finger while swiped.
 */
const DRAWER_SLIDE =
	"[transform:translateY(var(--drawer-swipe-movement-y,0px))] data-ending-style:[transform:translateY(calc(100%_+_1rem_+_env(safe-area-inset-bottom)))] data-starting-style:[transform:translateY(calc(100%_+_1rem_+_env(safe-area-inset-bottom)))]";

/**
 * How much of the screen the on-screen keyboard covers, and how far the
 * browser scrolled the page to show the focused field. The keyboard covers
 * the bottom of the page without resizing it, so the drawer steps up by this.
 */
function useKeyboardInset(): CSSProperties | undefined {
	const [inset, setInset] = useState<CSSProperties | undefined>(undefined);
	useEffect(() => {
		const visual = window.visualViewport;
		if (!visual) {
			return;
		}
		const update = () => {
			const covered = window.innerHeight - visual.height - visual.offsetTop;
			setInset(
				covered >= KEYBOARD_MIN_INSET
					? { bottom: covered, top: visual.offsetTop }
					: undefined
			);
		};
		update();
		visual.addEventListener("resize", update);
		visual.addEventListener("scroll", update);
		return () => {
			visual.removeEventListener("resize", update);
			visual.removeEventListener("scroll", update);
		};
	}, []);
	return inset;
}

/**
 * While the drawer's content is scrolled down, a pull down scrolls it back up
 * and must not drag the drawer, also when the finger lands on an inner
 * scrolling box (a code sample, a list) that is itself at its top.
 */
function keepPullsForScrolling(event: UIEvent<HTMLDivElement>) {
	const body = event.currentTarget;
	body.toggleAttribute("data-base-ui-swipe-ignore", body.scrollTop > 0);
}

/** Inside the portal, so it counts only while the drawer is on the screen. */
function DrawerOnScreen() {
	useEffect(drawerShown, []);
	return null;
}

export type PhoneDrawerContentProps = Omit<
	ComponentProps<typeof DrawerPrimitive.Popup>,
	"className" | "render" | "style" | "children"
> & {
	/**
	 * Leave out the padded, scrolling body: for content that lays itself out
	 * and scrolls on its own (the agent chat).
	 */
	bare?: boolean;
	children?: ReactNode;
	/** Classes of the scrolling body (or of the bare content box). */
	className?: string;
	/** Classes of the card itself, e.g. a fixed height. */
	popupClassName?: string;
	/** A Close button for keyboard and screen reader users. */
	showCloseButton?: boolean;
};

export function PhoneDrawerContent({
	bare = false,
	children,
	className,
	initialFocus,
	popupClassName,
	showCloseButton = true,
	...props
}: PhoneDrawerContentProps) {
	const popupRef = useRef<HTMLDivElement>(null);
	const keyboard = useKeyboardInset();
	return (
		<DrawerPrimitive.Portal data-slot="drawer-portal">
			<DrawerPrimitive.Backdrop
				className={cn(
					"fixed inset-0 isolate z-50 bg-black/30 opacity-[calc(1_-_var(--drawer-swipe-progress,0))] transition-opacity duration-[450ms] data-ending-style:opacity-0 data-starting-style:opacity-0 data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*400ms)] data-swiping:duration-0 supports-backdrop-filter:backdrop-blur-sm",
					DRAWER_EASE
				)}
				data-slot="drawer-overlay"
			/>
			<DrawerOnScreen />
			{/* The card floats 8px from the screen's edges, clear of the home
			    bar, and is never taller than half the screen. */}
			<DrawerPrimitive.Viewport
				className="fixed inset-0 z-50 flex items-end justify-center px-2 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
				data-slot="drawer-viewport"
				style={keyboard}
			>
				<DrawerPrimitive.Popup
					className={cn(
						DRAWER_POPUP,
						DRAWER_EASE,
						DRAWER_SLIDE,
						popupClassName
					)}
					data-slot="drawer-content"
					// Without a field asked for, focus stays on the drawer itself,
					// so the keyboard does not jump up over it as it opens.
					initialFocus={initialFocus ?? popupRef}
					ref={popupRef}
					{...props}
				>
					<div
						aria-hidden="true"
						className="mx-auto mt-3 h-1.5 w-[100px] shrink-0 rounded-full bg-foreground/15"
						data-slot="drawer-handle"
					/>
					{bare ? (
						<DrawerPrimitive.Content
							className={cn("flex min-h-0 flex-1 flex-col", className)}
							data-slot="drawer-body"
						>
							{children}
						</DrawerPrimitive.Content>
					) : (
						<DrawerPrimitive.Content
							className={cn(
								DRAWER_BODY,
								// The header and footer carry the top and bottom space, so
								// they stick flush to the drawer's edges; other content
								// first or last keeps the same space as a margin.
								"[&>:first-child:not([data-slot=dialog-header]):not(:has([data-slot=dialog-header]))]:mt-4 [&>:last-child:not([data-slot=dialog-footer]):not(:has([data-slot=dialog-footer]))]:mb-5",
								className,
								// A dialog's own width cap is for the desktop dialog only.
								"max-w-none!"
							)}
							data-slot="drawer-body"
							onScroll={keepPullsForScrolling}
						>
							{children}
						</DrawerPrimitive.Content>
					)}
					{/* No X on phones: swipe down, tap outside or use the buttons.
					    Keyboard and screen reader users still get a Close. */}
					{showCloseButton && (
						<DrawerPrimitive.Close
							className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-3 focus-visible:right-4"
							data-slot="drawer-close"
							render={<Button size="sm" variant="secondary" />}
						>
							Close
						</DrawerPrimitive.Close>
					)}
				</DrawerPrimitive.Popup>
			</DrawerPrimitive.Viewport>
		</DrawerPrimitive.Portal>
	);
}
