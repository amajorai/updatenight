"use client";

import type { TableMeta } from "@tanstack/react-table";
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Label } from "@updatenight/ui/components/label";
import {
	RadioGroup,
	RadioGroupItem,
} from "@updatenight/ui/components/radio-group";
import { useAsRef } from "@updatenight/ui/hooks/use-as-ref";
import type { PasteDialogState } from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

interface DataGridPasteDialogProps<TData> {
	pasteDialog: PasteDialogState;
	tableMeta: TableMeta<TData>;
}

export function DataGridPasteDialog<TData>({
	tableMeta,
	pasteDialog,
}: DataGridPasteDialogProps<TData>) {
	const onPasteDialogOpenChange = tableMeta?.onPasteDialogOpenChange;
	const onCellsPaste = tableMeta?.onCellsPaste;

	if (!pasteDialog.open) {
		return null;
	}

	return (
		<PasteDialog
			onCellsPaste={onCellsPaste}
			onPasteDialogOpenChange={onPasteDialogOpenChange}
			pasteDialog={pasteDialog}
		/>
	);
}

interface PasteDialogProps
	extends Pick<TableMeta<unknown>, "onPasteDialogOpenChange" | "onCellsPaste">,
		Required<Pick<TableMeta<unknown>, "pasteDialog">> {}

const PasteDialog = React.memo(PasteDialogImpl, (prev, next) => {
	if (prev.pasteDialog.open !== next.pasteDialog.open) {
		return false;
	}
	if (!next.pasteDialog.open) {
		return true;
	}
	if (prev.pasteDialog.rowsNeeded !== next.pasteDialog.rowsNeeded) {
		return false;
	}

	return true;
});

function PasteDialogImpl({
	pasteDialog,
	onPasteDialogOpenChange,
	onCellsPaste,
}: PasteDialogProps) {
	const propsRef = useAsRef({
		onPasteDialogOpenChange,
		onCellsPaste,
	});

	const expandValueRef = React.useRef<string>("expand");

	const onOpenChange = React.useCallback(
		(open: boolean) => {
			propsRef.current.onPasteDialogOpenChange?.(open);
		},
		[propsRef]
	);

	const onCancel = React.useCallback(() => {
		propsRef.current.onPasteDialogOpenChange?.(false);
	}, [propsRef]);

	const onContinue = React.useCallback(() => {
		propsRef.current.onCellsPaste?.(expandValueRef.current === "expand");
	}, [propsRef]);

	return (
		<Credenza onOpenChange={onOpenChange} open={pasteDialog.open}>
			<CredenzaContent data-grid-popover="">
				<CredenzaHeader>
					<CredenzaTitle>Do you want to add more rows?</CredenzaTitle>
					<CredenzaDescription>
						We need <strong>{pasteDialog.rowsNeeded}</strong> additional row
						{pasteDialog.rowsNeeded === 1 ? "" : "s"} to paste everything from
						your clipboard.
					</CredenzaDescription>
				</CredenzaHeader>
				<RadioGroup
					className="flex flex-col gap-3 py-1"
					defaultValue="expand"
					onValueChange={(value) => {
						expandValueRef.current = value;
					}}
				>
					<div className="flex cursor-pointer items-start gap-3">
						<RadioGroupItem
							className="mt-0.5"
							id="paste-expand"
							value="expand"
						/>
						<Label
							className="flex cursor-pointer flex-col gap-1 font-normal"
							htmlFor="paste-expand"
						>
							<span className="font-medium text-sm leading-none">
								Create new rows
							</span>
							<span className="font-normal text-muted-foreground text-sm">
								Add {pasteDialog.rowsNeeded} new row
								{pasteDialog.rowsNeeded === 1 ? "" : "s"} to the table and paste
								all data
							</span>
						</Label>
					</div>
					<div className="flex cursor-pointer items-start gap-3">
						<RadioGroupItem
							className="mt-0.5"
							id="paste-no-expand"
							value="no-expand"
						/>
						<Label
							className="flex cursor-pointer flex-col gap-1 font-normal"
							htmlFor="paste-no-expand"
						>
							<span className="font-medium text-sm leading-none">
								Keep current rows
							</span>
							<span className="font-normal text-muted-foreground text-sm">
								Paste only what fits in the existing rows
							</span>
						</Label>
					</div>
				</RadioGroup>
				<CredenzaFooter>
					<Button onClick={onCancel} variant="outline">
						Cancel
					</Button>
					<Button onClick={onContinue}>Continue</Button>
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}
