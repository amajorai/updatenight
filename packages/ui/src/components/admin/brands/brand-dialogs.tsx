"use client";

import { AdminFormDialog } from "@updatenight/ui/components/admin/admin-form-dialog";
import { BrandForm } from "@updatenight/ui/components/admin/brands/brand-form";
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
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
		<AdminFormDialog
			className="sm:max-w-lg"
			onClose={onClose}
			open={initial !== null}
			title={title}
		>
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
		</AdminFormDialog>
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
		<Credenza
			onOpenChange={(open) => {
				if (!open) {
					onClose();
				}
			}}
			open={brand !== null}
		>
			<CredenzaContent>
				<CredenzaHeader>
					<CredenzaTitle>Delete brand</CredenzaTitle>
					<CredenzaDescription>
						Permanently delete <strong>{brand?.name}</strong>? This cannot be
						undone.
					</CredenzaDescription>
				</CredenzaHeader>
				<CredenzaFooter>
					<Button onClick={onClose} variant="secondary">
						Cancel
					</Button>
					<Button onClick={onConfirm} variant="destructive">
						Delete
					</Button>
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}
