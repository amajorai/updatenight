"use client";
import { Dialog } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { cn } from "../lib/utils";

interface DrawerProps {
	children: ReactNode;
	className?: string;
	onClose: () => void;
	open: boolean;
	title?: string;
}

export function Drawer({
	open,
	onClose,
	title,
	children,
	className,
}: DrawerProps) {
	return (
		<Dialog.Root onOpenChange={(v: boolean) => !v && onClose()} open={open}>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-40 bg-black/60" />
				<Dialog.Popup
					className={cn(
						"fixed top-0 right-0 z-50 h-full w-full max-w-md overflow-y-auto bg-[#111] p-6",
						className
					)}
				>
					{title && (
						<div className="mb-6 flex items-center justify-between">
							<Dialog.Title className="font-semibold text-base text-white">
								{title}
							</Dialog.Title>
							<Dialog.Close className="text-sm text-white/40 transition-colors hover:text-white">
								Close
							</Dialog.Close>
						</div>
					)}
					{children}
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
