"use client";

import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import type { ReactNode } from "react";

/** A titled dialog around an admin create or edit form; closing calls `onClose`. */
export function AdminFormDialog({
	children,
	className,
	onClose,
	open,
	title,
}: {
	children: ReactNode;
	className?: string;
	onClose: () => void;
	open: boolean;
	title: ReactNode;
}) {
	return (
		<Dialog
			onOpenChange={(next) => {
				if (!next) {
					onClose();
				}
			}}
			open={open}
		>
			<DialogContent className={className}>
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
				</DialogHeader>
				{children}
			</DialogContent>
		</Dialog>
	);
}
