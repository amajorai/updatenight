"use client";

import { BrandForm } from "@updatenight/ui/components/admin/brands/brand-form";
import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import type { BrandInput, BrandRow } from "@updatenight/ui/lib/admin/brands";

/** The create and the edit dialog: a BrandForm while `initial` is set. */
export function BrandFormDialog({
	error,
	initial,
	onClose,
	onSubmit,
	saving,
	submitLabel,
	title,
}: {
	error: string | null;
	initial: BrandInput | null;
	onClose: () => void;
	onSubmit: (values: BrandInput) => Promise<void>;
	saving: boolean;
	submitLabel: string;
	title: string;
}) {
	return (
		<Dialog
			onOpenChange={(open) => {
				if (!open) {
					onClose();
				}
			}}
			open={initial !== null}
		>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
				</DialogHeader>
				{initial && (
					<BrandForm
						error={error}
						initial={initial}
						onCancel={onClose}
						onSubmit={onSubmit}
						saving={saving}
						submitLabel={submitLabel}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}

export function DeleteBrandDialog({
	brand,
	onClose,
	onConfirm,
}: {
	brand: BrandRow | null;
	onClose: () => void;
	onConfirm: () => void;
}) {
	return (
		<Dialog
			onOpenChange={(open) => {
				if (!open) {
					onClose();
				}
			}}
			open={brand !== null}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Delete brand</DialogTitle>
					<DialogDescription>
						Permanently delete <strong>{brand?.name}</strong>? This cannot be
						undone.
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button onClick={onClose} variant="outline">
						Cancel
					</Button>
					<Button onClick={onConfirm} variant="destructive">
						Delete
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
