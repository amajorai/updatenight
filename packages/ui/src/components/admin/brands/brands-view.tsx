"use client";

import { AdminGridToolbar } from "@updatenight/ui/components/admin/admin-grid-toolbar";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	AdminPage,
	AdminPageHeader,
} from "@updatenight/ui/components/admin/admin-page";
import {
	BrandFormDialog,
	DeleteBrandDialog,
} from "@updatenight/ui/components/admin/brands/brand-dialogs";
import { BRAND_COLUMNS } from "@updatenight/ui/components/admin/brands/brands-columns";
import { Button } from "@updatenight/ui/components/button";
import {
	DropDrawerItem,
	DropDrawerSeparator,
} from "@updatenight/ui/components/drop-drawer";
import { useAdminFormSubmit } from "@updatenight/ui/hooks/admin/use-admin-form-submit";
import { useAdminGrid } from "@updatenight/ui/hooks/admin/use-admin-grid";
import { useAdminRows } from "@updatenight/ui/hooks/admin/use-admin-rows";
import { useBrandLogoUpload } from "@updatenight/ui/hooks/admin/use-brand-logo-upload";
import { useBulkRunner } from "@updatenight/ui/hooks/admin/use-bulk-runner";
import {
	type AdminActionResult,
	countLabel,
} from "@updatenight/ui/lib/admin/action-result";
import {
	type BrandInput,
	type BrandRow,
	brandToInput,
	EMPTY_BRAND_FORM,
} from "@updatenight/ui/lib/admin/brands";
import { sendChanges } from "@updatenight/ui/lib/admin/changed-fields";
import { rowAt, selectedRowIds } from "@updatenight/ui/lib/admin/grid-rows";
import { CheckIcon, PencilIcon, TrashIcon, UploadIcon } from "lucide-react";
import { useState } from "react";

export interface BrandsApi {
	bulkDelete: (ids: string[]) => Promise<AdminActionResult>;
	bulkVerify: (ids: string[]) => Promise<AdminActionResult>;
	create: (input: BrandInput) => Promise<AdminActionResult>;
	fetchAll: () => Promise<BrandRow[]>;
	remove: (id: string) => Promise<AdminActionResult>;
	update: (
		id: string,
		patch: Partial<BrandInput>
	) => Promise<AdminActionResult>;
}

const BRANDS_QUERY_KEY = ["admin", "brands"] as const;

export function BrandsView({
	api,
	initialItems,
	title,
}: {
	api: BrandsApi;
	initialItems?: BrandRow[];
	/** "Publishers" in apps/web, "Brands" in apps/web-tanstack. */
	title: string;
}) {
	const {
		grid: { DataGrid },
	} = useAdminKit();
	const brands = useAdminRows<BrandRow>({
		initialData: initialItems,
		queryFn: api.fetchAll,
		queryKey: BRANDS_QUERY_KEY,
	});
	const [creating, setCreating] = useState(false);
	const [editing, setEditing] = useState<BrandRow | null>(null);
	const form = useAdminFormSubmit(brands.invalidate);
	const [deleteTarget, setDeleteTarget] = useState<BrandRow | null>(null);
	const logo = useBrandLogoUpload(brands.invalidate);

	const removeRows = (ids: string[]) =>
		brands.write({
			apply: (rows) => rows.filter((r) => !ids.includes(r._id)),
			failure: "Delete failed",
			request: () => api.bulkDelete(ids),
			success: `Deleted ${countLabel(ids.length, "brand")}`,
		});
	const verifyRows = (ids: string[]) =>
		brands.write({
			apply: (rows) =>
				rows.map((r) => (ids.includes(r._id) ? { ...r, verified: true } : r)),
			failure: "Failed",
			request: () => api.bulkVerify(ids),
			success: `Verified ${countLabel(ids.length, "brand")}`,
		});

	const grid = useAdminGrid<BrandRow>({
		columns: BRAND_COLUMNS,
		data: brands.rows,
		getRowId: (row) => row._id,
		onRowsDelete: (rows) => askToRemove(rows.map((r) => r._id)),
	});
	const bulk = useBulkRunner({
		onError: brands.invalidate,
		onSettled: () => grid.table.resetRowSelection(),
	});
	const selectedIds = selectedRowIds(grid.table);
	const askToRemove = (ids: string[]) =>
		bulk.run(() => removeRows(ids), {
			title: `Delete ${countLabel(ids.length, "publisher")}?`,
			description:
				"The selected publishers are deleted permanently. This cannot be undone.",
			actionLabel: "Delete",
			destructive: true,
		});

	async function handleDelete() {
		if (!deleteTarget) {
			return;
		}
		const target = deleteTarget;
		setDeleteTarget(null);
		await brands.write({
			apply: (rows) => rows.filter((r) => r._id !== target._id),
			failure: "Delete failed",
			request: () => api.remove(target._id),
		});
	}

	function openEditor(brand: BrandRow | null) {
		form.setError(null);
		if (brand) {
			setEditing(brand);
		} else {
			setCreating(true);
		}
	}

	function contextMenuExtraItems(rowIndex: number | null) {
		const row = rowAt(grid.table, rowIndex);
		if (!row) {
			return null;
		}
		return (
			<>
				<DropDrawerItem onClick={() => openEditor(row)}>
					<PencilIcon className="mr-2 size-3.5" />
					Edit
				</DropDrawerItem>
				<DropDrawerItem onClick={() => logo.pick(row.slug)}>
					<UploadIcon className="mr-2 size-3.5" />
					{logo.uploadingSlug === row.slug ? "Uploading…" : "Upload logo"}
				</DropDrawerItem>
				{!row.verified && (
					<DropDrawerItem
						onClick={() =>
							brands.write({
								apply: (rows) =>
									rows.map((r) =>
										r._id === row._id ? { ...r, verified: true } : r
									),
								failure: "Failed to verify",
								request: () => api.update(row._id, { verified: true }),
							})
						}
					>
						<CheckIcon className="mr-2 size-3.5" />
						Verify brand
					</DropDrawerItem>
				)}
				<DropDrawerSeparator />
				<DropDrawerItem
					onClick={() => setDeleteTarget(row)}
					variant="destructive"
				>
					<TrashIcon className="mr-2 size-3.5" />
					Delete
				</DropDrawerItem>
			</>
		);
	}

	return (
		<AdminPage fill>
			{bulk.confirmDialog}
			<input className="hidden" type="file" {...logo.inputProps} />

			<AdminPageHeader
				actions={
					<Button onClick={() => openEditor(null)} size="sm" variant="default">
						New brand
					</Button>
				}
				title={title}
			/>

			<AdminGridToolbar
				actions={[
					{
						label: "Verify",
						variant: "secondary",
						onClick: () => bulk.run(() => verifyRows(selectedIds)),
					},
					{
						label: "Delete",
						variant: "destructive",
						onClick: () => askToRemove(selectedIds),
					},
				]}
				busy={bulk.busy}
				selectedCount={selectedIds.length}
				table={grid.table}
			/>

			<DataGrid
				{...grid}
				contextMenuExtraItems={contextMenuExtraItems}
				fill
				label={title}
			/>

			<BrandFormDialog
				error={form.error}
				initial={creating ? EMPTY_BRAND_FORM : null}
				onClose={() => setCreating(false)}
				onSubmit={(values) =>
					form.submit(() => api.create(values), {
						close: () => setCreating(false),
					})
				}
				saving={form.saving}
				submitLabel="Create"
				title="New Brand"
			/>
			<BrandFormDialog
				error={form.error}
				initial={editing ? brandToInput(editing) : null}
				onClose={() => setEditing(null)}
				onSubmit={(values) =>
					editing
						? form.submit(
								() =>
									sendChanges(brandToInput(editing), values, (patch) =>
										api.update(editing._id, patch)
									),
								{ close: () => setEditing(null) }
							)
						: Promise.resolve()
				}
				saving={form.saving}
				submitLabel="Save"
				title="Edit Brand"
			/>
			<DeleteBrandDialog
				brand={deleteTarget}
				onClose={() => setDeleteTarget(null)}
				onConfirm={handleDelete}
			/>
		</AdminPage>
	);
}
