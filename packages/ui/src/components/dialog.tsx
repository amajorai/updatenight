"use client";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { cn } from "../lib/utils";

interface DialogProps {
	children: ReactNode;
	className?: string;
	onClose: () => void;
	open: boolean;
	title?: string;
}

export function Dialog({
	open,
	onClose,
	title,
	children,
	className,
}: DialogProps) {
	return (
		<DialogPrimitive.Root
			onOpenChange={(v: boolean) => !v && onClose()}
			open={open}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Backdrop className="fixed inset-0 z-40 bg-black/60" />
				<DialogPrimitive.Popup
					className={cn(
						"fixed top-1/2 left-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-md bg-popover p-6",
						className
					)}
				>
					{title && (
						<div className="mb-4 flex items-center justify-between">
							<DialogPrimitive.Title className="font-medium text-base text-foreground">
								{title}
							</DialogPrimitive.Title>
							<DialogPrimitive.Close className="text-foreground/40 text-sm transition-colors hover:text-foreground">
								Close
							</DialogPrimitive.Close>
						</div>
					)}
					{children}
				</DialogPrimitive.Popup>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
