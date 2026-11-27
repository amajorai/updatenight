"use client";

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@updatenight/ui/components/alert-dialog";
import { type ReactNode, useCallback, useRef, useState } from "react";

export interface ConfirmOptions {
	/** Label of the confirming button, for example "Delete entry". */
	actionLabel: string;
	cancelLabel?: string;
	/** What happens, naming the thing that is changed or deleted. */
	description?: ReactNode;
	/** Destructive actions get the destructive button style. */
	destructive?: boolean;
	title: string;
}

interface PendingConfirm extends ConfirmOptions {
	resolve: (confirmed: boolean) => void;
}

/**
 * Promise-based confirmation in an AlertDialog. Render `dialog` once in the
 * component, then `if (!(await confirm({...}))) return;`. Focus starts on
 * Cancel, so Enter never runs a destructive action by accident.
 */
export function useConfirm() {
	const [pending, setPending] = useState<PendingConfirm | null>(null);
	const cancelRef = useRef<HTMLButtonElement>(null);

	const confirm = useCallback(
		(options: ConfirmOptions) =>
			new Promise<boolean>((resolve) => {
				setPending({ ...options, resolve });
			}),
		[]
	);

	const settle = (confirmed: boolean) => {
		pending?.resolve(confirmed);
		setPending(null);
	};

	const dialog = (
		<AlertDialog
			onOpenChange={(open) => {
				if (!open) {
					settle(false);
				}
			}}
			open={pending !== null}
		>
			<AlertDialogContent initialFocus={cancelRef}>
				<AlertDialogHeader>
					<AlertDialogTitle>{pending?.title}</AlertDialogTitle>
					{pending?.description ? (
						<AlertDialogDescription>
							{pending.description}
						</AlertDialogDescription>
					) : null}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel ref={cancelRef}>
						{pending?.cancelLabel ?? "Cancel"}
					</AlertDialogCancel>
					<AlertDialogAction
						onClick={() => settle(true)}
						variant={pending?.destructive ? "destructive" : "default"}
					>
						{pending?.actionLabel}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);

	return { confirm, dialog };
}
