"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import {
	PhoneDrawerContent,
	PhoneDrawerRoot,
} from "@updatenight/ui/components/phone-drawer";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
	PopoverDescription,
	PopoverHeader,
	PopoverTitle,
	PopoverTrigger,
} from "@updatenight/ui/components/popover";
import { useBackStep } from "@updatenight/ui/hooks/use-back-step";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { cn } from "@updatenight/ui/lib/utils";
import {
	type ComponentProps,
	createContext,
	type ReactNode,
	useContext,
	useState,
} from "react";

/**
 * PopoverDrawer: the Credenza pattern for popovers. A popover next to its
 * trigger from 640px up, the shared bottom drawer on phones, with the same
 * parts as Popover (PopoverContent becomes PopoverDrawerContent, and so on).
 */

const PhoneContext = createContext(false);

type PopoverDrawerProps = Omit<
	PopoverPrimitive.Root.Props,
	"onOpenChange" | "children"
> & {
	children?: ReactNode;
	onOpenChange?: (open: boolean) => void;
};

function PopoverDrawer({
	children,
	defaultOpen = false,
	onOpenChange,
	onOpenChangeComplete,
	open: openProp,
	...props
}: PopoverDrawerProps) {
	const phone = useIsPhone();
	// Held here, so an open popover stays open when the window crosses 640px.
	const [ownOpen, setOwnOpen] = useState(defaultOpen);
	const open = openProp ?? ownOpen;
	const change = (next: boolean) => {
		setOwnOpen(next);
		onOpenChange?.(next);
	};
	// On phones, Back closes the drawer instead of leaving the page.
	useBackStep(phone, open, change);
	return (
		<PhoneContext.Provider value={phone}>
			{phone ? (
				<PhoneDrawerRoot
					onOpenChange={change}
					onOpenChangeComplete={onOpenChangeComplete}
					open={open}
				>
					{children}
				</PhoneDrawerRoot>
			) : (
				<Popover
					{...props}
					onOpenChange={(next) => change(next)}
					onOpenChangeComplete={onOpenChangeComplete}
					open={open}
				>
					{children}
				</Popover>
			)}
		</PhoneContext.Provider>
	);
}

function PopoverDrawerTrigger({
	closeDelay,
	delay,
	handle,
	openOnHover,
	payload,
	...props
}: ComponentProps<typeof PopoverTrigger>) {
	const phone = useContext(PhoneContext);
	if (!phone) {
		return (
			<PopoverTrigger
				closeDelay={closeDelay}
				delay={delay}
				handle={handle}
				openOnHover={openOnHover}
				payload={payload}
				{...props}
			/>
		);
	}
	return (
		<DrawerPrimitive.Trigger
			data-slot="popover-drawer-trigger"
			{...(props as ComponentProps<typeof DrawerPrimitive.Trigger>)}
		/>
	);
}

function PopoverDrawerClose(
	props: ComponentProps<typeof PopoverPrimitive.Close>
) {
	const phone = useContext(PhoneContext);
	return phone ? (
		<DrawerPrimitive.Close
			data-slot="popover-drawer-close"
			{...(props as ComponentProps<typeof DrawerPrimitive.Close>)}
		/>
	) : (
		<PopoverPrimitive.Close data-slot="popover-close" {...props} />
	);
}

type PopoverDrawerContentProps = ComponentProps<typeof PopoverContent> & {
	/** What a screen reader calls the phone drawer, when it has no title. */
	"aria-label"?: string;
	/**
	 * Leave out the phone drawer's own padding and scrolling, for content that
	 * lays itself out and scrolls inside.
	 */
	drawerBare?: boolean;
	/**
	 * Classes of the phone drawer's body. The popover's own className sets
	 * its desktop width and padding, so it is not used there.
	 */
	drawerClassName?: string;
};

function PopoverDrawerContent({
	align,
	alignOffset,
	anchor,
	children,
	className,
	collisionPadding,
	drawerBare,
	drawerClassName,
	finalFocus,
	initialFocus,
	side,
	sideOffset,
	...props
}: PopoverDrawerContentProps) {
	const phone = useContext(PhoneContext);
	if (!phone) {
		return (
			<PopoverContent
				align={align}
				alignOffset={alignOffset}
				anchor={anchor}
				className={className}
				collisionPadding={collisionPadding}
				finalFocus={finalFocus}
				initialFocus={initialFocus}
				side={side}
				sideOffset={sideOffset}
				{...props}
			>
				{children}
			</PopoverContent>
		);
	}
	return (
		<PhoneDrawerContent
			bare={drawerBare}
			className={cn("gap-4", drawerClassName)}
			finalFocus={
				finalFocus as ComponentProps<typeof DrawerPrimitive.Popup>["finalFocus"]
			}
			initialFocus={
				initialFocus as ComponentProps<
					typeof DrawerPrimitive.Popup
				>["initialFocus"]
			}
			{...(props as Omit<
				ComponentProps<typeof DrawerPrimitive.Popup>,
				"className" | "render" | "style"
			>)}
		>
			{children as ReactNode}
		</PhoneDrawerContent>
	);
}

function PopoverDrawerTitle({
	className,
	...props
}: ComponentProps<typeof PopoverTitle>) {
	const phone = useContext(PhoneContext);
	return phone ? (
		<DrawerPrimitive.Title
			className={cn("font-medium text-base", className)}
			data-slot="popover-title"
			{...(props as ComponentProps<typeof DrawerPrimitive.Title>)}
		/>
	) : (
		<PopoverTitle className={className} {...props} />
	);
}

function PopoverDrawerDescription({
	className,
	...props
}: ComponentProps<typeof PopoverDescription>) {
	const phone = useContext(PhoneContext);
	return phone ? (
		<DrawerPrimitive.Description
			className={cn("text-muted-foreground", className)}
			data-slot="popover-description"
			{...(props as ComponentProps<typeof DrawerPrimitive.Description>)}
		/>
	) : (
		<PopoverDescription className={className} {...props} />
	);
}

/** Lines the popover up with an element on desktop; on phones it just draws it. */
const PopoverDrawerAnchor = PopoverAnchor;

/** The popover's header: the same on both. */
const PopoverDrawerHeader = PopoverHeader;

/** Whether the parts are drawn as the phone drawer right now. */
function usePopoverDrawerIsPhone(): boolean {
	return useContext(PhoneContext);
}

export {
	PopoverDrawer,
	PopoverDrawerAnchor,
	PopoverDrawerClose,
	PopoverDrawerContent,
	PopoverDrawerDescription,
	PopoverDrawerHeader,
	PopoverDrawerTitle,
	PopoverDrawerTrigger,
	usePopoverDrawerIsPhone,
};
