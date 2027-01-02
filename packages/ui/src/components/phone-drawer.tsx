"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { Button } from "@updatenight/ui/components/button";
import { useKeyboardInset } from "@updatenight/ui/hooks/use-keyboard-inset";
import {
	startDrawerTouch,
	takesTyping,
} from "@updatenight/ui/lib/drawer-touch";
import { drawerShown } from "@updatenight/ui/lib/open-drawers";
import { cn } from "@updatenight/ui/lib/utils";
import {
	type ComponentProps,
	createContext,
	type ReactNode,
	type RefObject,
	type SyntheticEvent,
	type TouchEvent,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

/**
 * The phone drawer every overlay turns into below 640px: Credenza (dialogs
 * and sheets), DropDrawer (menus) and PopoverDrawer (popovers) all draw this
 * one card, so they look and move the same.
 *
 * It slides up from the bottom to half the screen. What does not fit there
 * can be pulled up to nearly the whole screen, and back down to half and then
 * closed. One made to write in opens at its full height (`startFull`). Its
 * heights are in styles/phone-drawer.css.
 */

/** The two heights, as parts of the screen. */
const HALF = 0.5;
const FULL = 1;
const HEIGHTS = [HALF, FULL];

/** How long the card takes to its new height, as in phone-drawer.css. */
const GROW_MS = 450;

interface DrawerHeight {
	/** It was pulled up to its full height. */
	full: boolean;
	/**
	 * It holds more than fits in half the screen, so there is a second height
	 * to go to. Follows its content and the keyboard.
	 */
	grows: boolean;
	setFull: (full: boolean) => void;
	setGrows: (grows: boolean) => void;
	/** It opens at its full height instead of half the screen. */
	startFull: boolean;
}

const HeightContext = createContext<DrawerHeight>({
	full: false,
	grows: false,
	setFull: () => undefined,
	setGrows: () => undefined,
	startFull: false,
});

/** The root of every phone drawer: PhoneDrawerContent must sit inside it. */
export function PhoneDrawerRoot({
	onOpenChange,
	startFull = false,
	...props
}: { startFull?: boolean } & Omit<
	DrawerPrimitive.Root.Props,
	| "defaultSnapPoint"
	| "onSnapPointChange"
	| "snapPoint"
	| "snapPoints"
	| "snapToSequentialPoints"
>) {
	const [full, setFull] = useState(startFull);
	const [grows, setGrows] = useState(false);
	const closing = useRef(false);
	const height = useMemo(
		() => ({ full, grows, setFull, setGrows, startFull }),
		[full, grows, startFull]
	);
	return (
		<HeightContext.Provider value={height}>
			<DrawerPrimitive.Root
				{...props}
				onOpenChange={(open, details) => {
					// Right after it closes, Base UI goes back to the first height.
					// The card would shrink on its way out, so that one is skipped.
					closing.current = !open;
					queueMicrotask(() => {
						closing.current = false;
					});
					onOpenChange?.(open, details);
				}}
				onSnapPointChange={(point) => {
					if (!closing.current) {
						// No height at all: it was pulled down to close. With one
						// height, Base UI calls that one full.
						setFull(grows && point === FULL);
					}
				}}
				snapPoint={full ? FULL : HALF}
				snapPoints={HEIGHTS}
				// A flick goes one height at a time, never from full to closed.
				snapToSequentialPoints
			/>
		</HeightContext.Provider>
	);
}

/**
 * The drawer's scrolling body. Its one column is the drawer's width
 * (minmax(0,1fr)), never the width of its widest child: a row that does not
 * fit (a strip of pills, a long link) scrolls or truncates inside the drawer
 * instead of pushing the whole body past the screen's edge.
 */
export const DRAWER_BODY =
	"grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-6 overflow-y-auto overscroll-contain px-5";

/** The card, inside the dialog that holds its height. */
export const DRAWER_CARD =
	"relative flex min-h-0 w-full flex-col overflow-hidden rounded-4xl bg-popover text-popover-foreground text-sm shadow-xl ring-1 ring-foreground/5 dark:ring-foreground/10";

/** Inside the portal, so it counts only while the drawer is on the screen. */
function DrawerOnScreen() {
	const { setFull, startFull } = useContext(HeightContext);
	useEffect(drawerShown, []);
	// The next time it opens at its first height again.
	useEffect(() => () => setFull(startFull), [setFull, startFull]);
	return null;
}

/** Inside the viewport, next to the dialog: measures whether it grows. */
function Measure({ dialog }: { dialog: RefObject<HTMLDivElement | null> }) {
	const { setGrows } = useContext(HeightContext);
	useLayoutEffect(() => {
		const box = dialog.current;
		const screen = box?.closest<HTMLElement>("[data-slot=drawer-viewport]");
		if (!(box && screen)) {
			return;
		}
		const measure = () =>
			setGrows(box.offsetHeight > screen.offsetHeight * HALF + 1);
		measure();
		const sizes = new ResizeObserver(measure);
		sizes.observe(box);
		sizes.observe(screen);
		return () => sizes.disconnect();
	}, [dialog, setGrows]);
	return null;
}

/**
 * Typing makes the drawer full, so the keyboard covers nothing: on a tap in
 * a field, on the first letter, and when the keyboard shows up. A field that
 * only has the focus because the drawer opened leaves it at half height.
 */
function useTyping(
	dialog: RefObject<HTMLDivElement | null>,
	keyboard: boolean
) {
	const { setFull } = useContext(HeightContext);
	useEffect(() => {
		const field = document.activeElement;
		if (!(keyboard && dialog.current?.contains(field) && takesTyping(field))) {
			return;
		}
		setFull(true);
		const timer = window.setTimeout(
			() => field?.scrollIntoView({ block: "nearest" }),
			GROW_MS
		);
		return () => window.clearTimeout(timer);
	}, [dialog, keyboard, setFull]);
	return (event: SyntheticEvent<HTMLElement>) => {
		// A drawer opened from this one is heard here too, and is not in it.
		if (
			event.currentTarget.contains(event.target as Node) &&
			takesTyping(event.target)
		) {
			setFull(true);
		}
	};
}

/**
 * The bar at the top. A tap switches between the two heights; a drawer with
 * one height has nothing to switch, so there it only shows where to pull.
 */
function Handle() {
	const { full, grows, setFull } = useContext(HeightContext);
	const bar = (
		<span className="block h-1.5 w-[100px] rounded-full bg-foreground/15" />
	);
	if (!grows) {
		return (
			<div
				aria-hidden="true"
				className="mx-auto mt-3 shrink-0"
				data-slot="drawer-handle"
			>
				{bar}
			</div>
		);
	}
	return (
		<button
			aria-expanded={full}
			aria-label={full ? "Make smaller" : "Make larger"}
			// Taps count a little below the bar too, over the content's margin.
			className="relative z-20 flex h-[18px] w-full shrink-0 items-end justify-center outline-none after:absolute after:inset-x-0 after:top-0 after:h-[26px] focus-visible:[&>span]:bg-ring"
			data-slot="drawer-handle"
			onClick={() => setFull(!full)}
			type="button"
		>
			{bar}
		</button>
	);
}

export type PhoneDrawerContentProps = Omit<
	ComponentProps<typeof DrawerPrimitive.Popup>,
	"className" | "render" | "style" | "children"
> & {
	/**
	 * Leave out the padded, scrolling body: for content that lays itself out
	 * and scrolls on its own (the agent chat). It fills both heights.
	 */
	bare?: boolean;
	children?: ReactNode;
	/** Classes of the scrolling body (or of the bare content box). */
	className?: string;
	/** A Close button for keyboard and screen reader users. */
	showCloseButton?: boolean;
};

export function PhoneDrawerContent({
	bare = false,
	children,
	className,
	initialFocus,
	showCloseButton = true,
	...props
}: PhoneDrawerContentProps) {
	const dialog = useRef<HTMLDivElement>(null);
	const backdrop = useRef<HTMLDivElement>(null);
	const endTouch = useRef<(() => void) | null>(null);
	const keyboard = useKeyboardInset();
	const { full, grows } = useContext(HeightContext);
	const onTyping = useTyping(dialog, keyboard !== undefined);

	useEffect(() => {
		if (!grows) {
			// Base UI leaves the progress of the second height behind.
			backdrop.current?.style.setProperty("--drawer-swipe-progress", "0");
		}
	}, [grows]);

	const letGo = () => {
		endTouch.current?.();
		endTouch.current = null;
	};
	const onTouchEnd = (event: TouchEvent) => {
		if (event.touches.length === 0) {
			letGo();
		}
	};
	// The card only listens in on what happens to its content.
	const listeners = {
		onClickCapture: onTyping,
		onInputCapture: onTyping,
		onTouchCancelCapture: onTouchEnd,
		onTouchEndCapture: onTouchEnd,
		onTouchStartCapture: (event: TouchEvent<HTMLElement>) => {
			letGo();
			endTouch.current = startDrawerTouch(
				event.target,
				event.currentTarget,
				full
			);
		},
	};

	return (
		<DrawerPrimitive.Portal data-slot="drawer-portal">
			<DrawerPrimitive.Backdrop
				className="fixed inset-0 isolate z-50 bg-black/30 transition-opacity duration-[450ms] ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*400ms)] data-swiping:duration-0 supports-backdrop-filter:backdrop-blur-sm"
				data-one-height={grows ? undefined : ""}
				data-slot="drawer-overlay"
				ref={backdrop}
			/>
			<DrawerOnScreen />
			{/* The card floats 8px from the screen's edges, clear of the home
			    bar, and leaves a strip of the page in view above it. */}
			<DrawerPrimitive.Viewport
				className="fixed inset-0 z-50 flex items-end justify-center px-2 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
				data-slot="drawer-viewport"
				style={keyboard}
			>
				<DrawerPrimitive.Popup
					className="outline-none"
					data-fill={bare ? "" : undefined}
					data-slot="drawer-content"
					// Without a field asked for, focus stays on the drawer itself,
					// so the keyboard does not jump up over it as it opens.
					initialFocus={initialFocus ?? dialog}
					ref={dialog}
					{...props}
				>
					<div className={DRAWER_CARD} data-slot="drawer-card" {...listeners}>
						<Handle />
						<DrawerPrimitive.Content
							className={
								bare
									? cn("flex min-h-0 flex-1 flex-col", className)
									: cn(
											DRAWER_BODY,
											// The header and footer carry the top and bottom space,
											// so they stick flush to the drawer's edges; other
											// content first or last keeps the same space as a
											// margin.
											"[&>:first-child:not([data-slot=dialog-header]):not(:has([data-slot=dialog-header]))]:mt-4 [&>:last-child:not([data-slot=dialog-footer]):not(:has([data-slot=dialog-footer]))]:mb-5",
											className,
											// A dialog's own width cap is for the desktop only.
											"max-w-none!"
										)
							}
							data-slot="drawer-body"
						>
							{children}
						</DrawerPrimitive.Content>
						{/* No X on phones: swipe down, tap outside or use the
						    buttons. Keyboard and screen reader users get a Close. */}
						{showCloseButton && (
							<DrawerPrimitive.Close
								className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-3 focus-visible:right-4"
								data-slot="drawer-close"
								render={<Button size="sm" variant="secondary" />}
							>
								Close
							</DrawerPrimitive.Close>
						)}
					</div>
				</DrawerPrimitive.Popup>
				<Measure dialog={dialog} />
			</DrawerPrimitive.Viewport>
		</DrawerPrimitive.Portal>
	);
}
