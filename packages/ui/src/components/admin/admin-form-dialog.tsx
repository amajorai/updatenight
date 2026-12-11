"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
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
		<Credenza
			onOpenChange={(next) => {
				if (!next) {
					onClose();
				}
			}}
			open={open}
		>
			<CredenzaContent className={className}>
				<CredenzaHeader>
					<CredenzaTitle>{title}</CredenzaTitle>
				</CredenzaHeader>
				{children}
			</CredenzaContent>
		</Credenza>
	);
}
