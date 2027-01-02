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
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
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
 *
 * On phones it is a drawer from the bottom; swiping it away or tapping
 * outside counts as Cancel.
 */
export function useConfirm() {
	const [pending, setPending] = useState<PendingConfirm | null>(null);
	const cancelRef = useRef<HTMLButtonElement>(null);
	const phone = useIsPhone();
	// The words stay up while it closes, so it does not empty as it leaves.
	const lastRef = useRef<ConfirmOptions | null>(null);
	if (pending) {
		lastRef.current = pending;
	}
	const shown = pending ?? lastRef.current;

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

	const onOpenChange = (open: boolean) => {
		if (!open) {
			settle(false);
		}
	};
	const actionVariant = shown?.destructive ? "destructive" : "default";
	const cancelLabel = shown?.cancelLabel ?? "Cancel";

	const dialog = phone ? (
		<Credenza onOpenChange={onOpenChange} open={pending !== null}>
			<CredenzaContent
				initialFocus={cancelRef}
				role="alertdialog"
				showCloseButton={false}
			>
				<CredenzaHeader>
					<CredenzaTitle className="text-lg leading-snug">
						{shown?.title}
					</CredenzaTitle>
					{shown?.description ? (
						<CredenzaDescription>{shown.description}</CredenzaDescription>
					) : null}
				</CredenzaHeader>
				<CredenzaFooter>
					<CredenzaClose
						ref={cancelRef}
						render={<Button variant="secondary" />}
					>
						{cancelLabel}
					</CredenzaClose>
					<Button onClick={() => settle(true)} variant={actionVariant}>
						{shown?.actionLabel}
					</Button>
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	) : (
		<AlertDialog onOpenChange={onOpenChange} open={pending !== null}>
			<AlertDialogContent initialFocus={cancelRef}>
				<AlertDialogHeader>
					<AlertDialogTitle>{shown?.title}</AlertDialogTitle>
					{shown?.description ? (
						<AlertDialogDescription>{shown.description}</AlertDialogDescription>
					) : null}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel ref={cancelRef}>{cancelLabel}</AlertDialogCancel>
					<AlertDialogAction
						onClick={() => settle(true)}
						variant={actionVariant}
					>
						{shown?.actionLabel}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);

	return { confirm, dialog };
}
