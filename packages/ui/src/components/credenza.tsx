"use client";

import type { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@updatenight/ui/components/dialog";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { cn } from "@updatenight/ui/lib/utils";
import {
	type ComponentProps,
	type CSSProperties,
	createContext,
	type ReactNode,
	type UIEvent,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";

/**
 * Credenza: one modal that is a centered dialog from 640px up and a drawer
 * that slides up from the bottom on phones. Same parts and props as Dialog,
 * so a dialog moves over by renaming its tags.
 *
 * Both halves are Base UI (Dialog and Drawer), so selects, menus and
 * comboboxes inside keep working on phones.
 */

const PhoneContext = createContext(false);

/** Below this, a shrunken visual viewport is browser chrome, not a keyboard. */
const KEYBOARD_MIN_INSET = 120;

const DRAWER_EASE = "ease-[cubic-bezier(0.32,0.72,0,1)]";
/**
 * Closed, the card sits past its own height and the gap under it, so it
 * fully leaves the screen. Open, it follows the finger while swiped.
 */
const DRAWER_SLIDE =
	"[transform:translateY(var(--drawer-swipe-movement-y,0px))] data-ending-style:[transform:translateY(calc(100%_+_1rem_+_env(safe-area-inset-bottom)))] data-starting-style:[transform:translateY(calc(100%_+_1rem_+_env(safe-area-inset-bottom)))]";

interface CredenzaProps {
	children?: ReactNode;
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean) => void;
	open?: boolean;
}

function Credenza({
	children,
	defaultOpen = false,
	onOpenChange,
	open: openProp,
}: CredenzaProps) {
	const phone = useIsPhone();
	// Held here, not in the dialog or the drawer, so an open modal stays open
	// when the window crosses 640px and one is swapped for the other.
	const [ownOpen, setOwnOpen] = useState(defaultOpen);
	const open = openProp ?? ownOpen;
	const change = (next: boolean) => {
		setOwnOpen(next);
		onOpenChange?.(next);
	};
	return (
		<PhoneContext.Provider value={phone}>
			{phone ? (
				<DrawerPrimitive.Root onOpenChange={change} open={open}>
					{children}
				</DrawerPrimitive.Root>
			) : (
				<Dialog onOpenChange={change} open={open}>
					{children}
				</Dialog>
			)}
		</PhoneContext.Provider>
	);
}

function CredenzaTrigger(props: DialogPrimitive.Trigger.Props) {
	const phone = useContext(PhoneContext);
	return phone ? (
		<DrawerPrimitive.Trigger data-slot="drawer-trigger" {...props} />
	) : (
		<DialogTrigger {...props} />
	);
}

function CredenzaClose(props: DialogPrimitive.Close.Props) {
	const phone = useContext(PhoneContext);
	return phone ? (
		<DrawerPrimitive.Close data-slot="drawer-close" {...props} />
	) : (
		<DialogClose {...props} />
	);
}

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

type CredenzaContentProps = Omit<
	DialogPrimitive.Popup.Props,
	"className" | "render" | "style"
> & {
	className?: string;
	showCloseButton?: boolean;
};

function CredenzaDrawerContent({
	children,
	className,
	initialFocus,
	showCloseButton,
	...props
}: CredenzaContentProps) {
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
			{/* The card floats 8px from the screen's edges, clear of the home
			    bar, and never grows into the status bar. */}
			<DrawerPrimitive.Viewport
				className="fixed inset-0 z-50 flex items-end justify-center px-2 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
				data-slot="drawer-viewport"
				style={keyboard}
			>
				<DrawerPrimitive.Popup
					className={cn(
						"relative flex max-h-full w-full flex-col overflow-hidden rounded-4xl bg-popover text-popover-foreground text-sm shadow-xl outline-none ring-1 ring-foreground/5 transition-transform duration-[450ms] will-change-transform data-swiping:select-none data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*400ms)] data-swiping:duration-0 dark:ring-foreground/10",
						DRAWER_EASE,
						DRAWER_SLIDE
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
					<DrawerPrimitive.Content
						className={cn(
							"grid min-h-0 flex-1 gap-6 overflow-y-auto overscroll-contain px-5 pt-4 pb-5",
							className,
							// A dialog's own width cap is for the desktop dialog only.
							"max-w-none!"
						)}
						data-slot="drawer-body"
						onScroll={keepPullsForScrolling}
					>
						{children}
					</DrawerPrimitive.Content>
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

function CredenzaContent({
	showCloseButton = true,
	...props
}: CredenzaContentProps) {
	const phone = useContext(PhoneContext);
	return phone ? (
		<CredenzaDrawerContent showCloseButton={showCloseButton} {...props} />
	) : (
		<DialogContent showCloseButton={showCloseButton} {...props} />
	);
}

function CredenzaHeader(props: ComponentProps<"div">) {
	return <DialogHeader {...props} />;
}

/** The part between header and footer, for callers that want one wrapper. */
function CredenzaBody({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn("grid gap-4", className)}
			data-slot="credenza-body"
			{...props}
		/>
	);
}

function CredenzaFooter({
	className,
	showCloseButton = false,
	children,
	...props
}: ComponentProps<"div"> & {
	showCloseButton?: boolean;
}) {
	return (
		<div
			className={cn(
				"flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
				className
			)}
			data-slot="dialog-footer"
			{...props}
		>
			{children}
			{showCloseButton && (
				<CredenzaClose render={<Button variant="outline" />}>
					Close
				</CredenzaClose>
			)}
		</div>
	);
}

function CredenzaTitle({ className, ...props }: DialogPrimitive.Title.Props) {
	const phone = useContext(PhoneContext);
	return phone ? (
		<DrawerPrimitive.Title
			className={cn(
				"font-heading font-medium text-base leading-none",
				className
			)}
			data-slot="dialog-title"
			{...props}
		/>
	) : (
		<DialogTitle className={className} {...props} />
	);
}

function CredenzaDescription({
	className,
	...props
}: DialogPrimitive.Description.Props) {
	const phone = useContext(PhoneContext);
	return phone ? (
		<DrawerPrimitive.Description
			className={cn(
				"text-muted-foreground text-sm *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
				className
			)}
			data-slot="dialog-description"
			{...props}
		/>
	) : (
		<DialogDescription className={className} {...props} />
	);
}

export {
	Credenza,
	CredenzaBody,
	CredenzaClose,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
	CredenzaTrigger,
};
