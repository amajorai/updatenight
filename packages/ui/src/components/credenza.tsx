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
import {
	PhoneDrawerContent,
	PhoneDrawerRoot,
} from "@updatenight/ui/components/phone-drawer";
import {
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@updatenight/ui/components/sheet";
import { useBackStep } from "@updatenight/ui/hooks/use-back-step";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { cn } from "@updatenight/ui/lib/utils";
import {
	type ComponentProps,
	type CSSProperties,
	createContext,
	type ReactNode,
	useContext,
	useState,
} from "react";

/**
 * Credenza: one modal that is a centered dialog from 640px up and a drawer
 * that slides up from the bottom on phones. Same parts and props as Dialog,
 * so a dialog moves over by renaming its tags. With `side` on its content it
 * is a sheet from that side on iPad and desktop instead of the dialog.
 *
 * Both halves are Base UI (Dialog and Drawer), so selects, menus and
 * comboboxes inside keep working on phones.
 *
 * On phones the drawer opens at half the screen and can be pulled up. Its
 * content scrolls inside it, while the handle, CredenzaHeader and
 * CredenzaFooter stay in place.
 */

const PhoneContext = createContext(false);

/** The side of the screen a sheet slides in from, on iPad and desktop. */
type CredenzaSide = "top" | "right" | "bottom" | "left";

/**
 * Set inside a CredenzaContent drawn as a sheet, so its header, footer,
 * title and description take the sheet's look on iPad and desktop.
 */
const SheetSideContext = createContext<CredenzaSide | null>(null);

interface CredenzaProps {
	/**
	 * Off for a modal with an address of its own (a dialog route): its page
	 * change already gives Back a step, so the drawer adds none.
	 */
	backStep?: boolean;
	children?: ReactNode;
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean) => void;
	open?: boolean;
	/** On phones it opens at its full height, as for a place to write in. */
	startFull?: boolean;
}

function Credenza({
	backStep = true,
	children,
	defaultOpen = false,
	onOpenChange,
	open: openProp,
	startFull = false,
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
	// On phones, Back closes the drawer instead of leaving the page.
	useBackStep(phone && backStep, open, change);
	return (
		<PhoneContext.Provider value={phone}>
			{phone ? (
				<PhoneDrawerRoot
					onOpenChange={change}
					open={open}
					startFull={startFull}
				>
					{children}
				</PhoneDrawerRoot>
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

type CredenzaContentProps = Omit<
	DialogPrimitive.Popup.Props,
	"className" | "render" | "style"
> & {
	/** On phones: content that lays itself out and scrolls on its own. */
	bare?: boolean;
	className?: string;
	/** Size and place of the dialog where they change, as for a keyboard. */
	dialogStyle?: CSSProperties;
	showCloseButton?: boolean;
	/**
	 * Draw it as a sheet from this side on iPad and desktop, in place of the
	 * centered dialog. On phones it is the bottom drawer either way.
	 */
	side?: CredenzaSide;
};

function CredenzaContent({
	bare = false,
	dialogStyle,
	showCloseButton = true,
	side,
	...props
}: CredenzaContentProps) {
	const phone = useContext(PhoneContext);
	if (phone) {
		return (
			<PhoneDrawerContent
				bare={bare}
				showCloseButton={showCloseButton}
				{...props}
			/>
		);
	}
	if (side) {
		return (
			<SheetSideContext.Provider value={side}>
				<SheetContent
					showCloseButton={showCloseButton}
					side={side}
					{...props}
				/>
			</SheetSideContext.Provider>
		);
	}
	return (
		<DialogContent
			showCloseButton={showCloseButton}
			style={dialogStyle}
			{...props}
		/>
	);
}

/** Pinned to the top of the phone drawer while its content scrolls. */
const PHONE_HEADER = "sticky top-0 z-10 -mx-5 bg-popover px-5 pt-4 pb-1";

/**
 * Pinned to the bottom of the phone drawer while its content scrolls. Its
 * buttons are as high as a finger needs.
 */
const PHONE_FOOTER =
	"sticky bottom-0 z-10 -mx-5 bg-popover px-5 pt-3 pb-5 [&>a]:min-h-11 [&>button]:min-h-11";

function CredenzaHeader({ className, ...props }: ComponentProps<"div">) {
	const phone = useContext(PhoneContext);
	const sheet = useContext(SheetSideContext);
	if (sheet && !phone) {
		return <SheetHeader className={className} {...props} />;
	}
	return (
		<DialogHeader className={cn(className, phone && PHONE_HEADER)} {...props} />
	);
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
	const phone = useContext(PhoneContext);
	const sheet = useContext(SheetSideContext);
	return (
		<div
			className={cn(
				"flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
				sheet && !phone && "mt-auto shrink-0 p-6",
				className,
				phone && PHONE_FOOTER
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
	const sheet = useContext(SheetSideContext);
	if (sheet && !phone) {
		return <SheetTitle className={className} {...props} />;
	}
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
	const sheet = useContext(SheetSideContext);
	if (sheet && !phone) {
		return <SheetDescription className={className} {...props} />;
	}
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

/** Kept here too, for code that reads it from Credenza. */
export { DRAWER_BODY } from "@updatenight/ui/components/phone-drawer";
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
