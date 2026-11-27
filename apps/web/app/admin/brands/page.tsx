"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { CheckIcon, PencilIcon, TrashIcon, UploadIcon } from "lucide-react";
import { type FormEvent, useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/src/components/confirm-dialog";
import { DataGrid } from "@/src/components/data-grid/data-grid";
import { DataGridFilterMenu } from "@/src/components/data-grid/data-grid-filter-menu";
import { getDataGridSelectColumn } from "@/src/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@/src/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@/src/components/data-grid/data-grid-view-menu";
import { PageHeader } from "@/src/components/page-header";
import { useDataGrid } from "@/src/hooks/use-data-grid";
import {
	bulkDeleteBrandsAction,
	bulkVerifyBrandsAction,
	createBrandAction,
	deleteBrandAction,
	fetchAdminBrandsAction,
	updateBrandAction,
} from "./actions";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface BrandRow {
	_id: string;
	description?: string;
	entryCount: number;
	logo?: string;
	name: string;
	slug: string;
	verified: boolean;
	website?: string;
}

interface BrandInput {
	description: string;
	name: string;
	slug: string;
	verified: boolean;
	website: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const RE_NON_SLUG = /[^a-z0-9]+/g;
const RE_TRIM_DASHES = /^-+|-+$/g;

function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(RE_NON_SLUG, "-")
		.replace(RE_TRIM_DASHES, "");
}

const EMPTY_FORM: BrandInput = {
	name: "",
	slug: "",
	website: "",
	description: "",
	verified: false,
};

// ---------------------------------------------------------------------------
// Query key
// ---------------------------------------------------------------------------

const BRANDS_QUERY_KEY = ["admin", "brands"] as const;

// ---------------------------------------------------------------------------
// Column definitions
// ---------------------------------------------------------------------------

const BRAND_COLUMNS: ColumnDef<BrandRow>[] = [
	getDataGridSelectColumn<BrandRow>(),
	{
		id: "logo",
		header: "Logo",
		size: 52,
		enableSorting: false,
		cell: ({ row }) => {
			const brand = row.original;
			return brand.logo ? (
				// biome-ignore lint/performance/noImgElement: admin page with dynamic brand logo URLs
				<img
					alt={brand.name}
					className="ml-2 size-6 rounded object-cover ring-1 ring-foreground/10"
					height={24}
					src={brand.logo}
					width={24}
				/>
			) : (
				<div className="ml-2 flex size-6 items-center justify-center rounded bg-foreground/10 font-medium text-foreground/40 text-xs">
					{brand.name[0]}
				</div>
			);
		},
	},
	{
		accessorKey: "name",
		header: "Name",
		size: 200,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "slug",
		header: "Slug",
		size: 160,
		cell: ({ getValue }) => (
			<span className="px-2 font-mono text-muted-foreground text-xs">
				{getValue() as string}
			</span>
		),
	},
	{
		accessorKey: "website",
		header: "Website",
		size: 200,
		meta: { cell: { variant: "url" } },
	},
	{
		accessorKey: "verified",
		header: "Verified",
		size: 80,
		cell: ({ getValue }) => {
			const verified = getValue() === true;
			return (
				<span
					aria-label={verified ? "Verified" : "Not verified"}
					className="px-2"
					role="img"
				>
					{verified ? (
						<CheckIcon aria-hidden="true" className="size-4 text-primary" />
					) : null}
				</span>
			);
		},
	},
	{
		accessorKey: "entryCount",
		header: "Entries",
		size: 80,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-sm">
				{getValue() as number}
			</span>
		),
	},
	{
		accessorKey: "description",
		header: "Description",
		size: 280,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "createdAt",
		header: "Created",
		size: 110,
		cell: ({ getValue }) => {
			const value = getValue() as string | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{value ? new Date(value).toLocaleDateString() : "–"}
				</span>
			);
		},
	},
];

// ---------------------------------------------------------------------------
// BrandForm
// ---------------------------------------------------------------------------

function BrandForm({
	error,
	initial,
	onCancel,
	onSubmit,
	saving,
	submitLabel,
}: {
	error: string | null;
	initial: BrandInput;
	onCancel: () => void;
	onSubmit: (values: BrandInput) => Promise<void>;
	saving: boolean;
	submitLabel: string;
}) {
	const [form, setForm] = useState<BrandInput>(initial);
	const [autoSlug, setAutoSlug] = useState(!initial.slug);

	function set<K extends keyof BrandInput>(key: K, value: BrandInput[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		await onSubmit(form);
	}

	return (
		<form className="space-y-4" onSubmit={handleSubmit}>
			{error && (
				<div className="rounded bg-red-500/10 px-3 py-2 text-red-400 text-sm">
					{error}
				</div>
			)}
			<div className="grid grid-cols-2 gap-4">
				<div className="flex flex-col gap-1">
					<Label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="b-name"
					>
						Name <span className="text-red-400">*</span>
					</Label>
					<Input
						id="b-name"
						onChange={(e) => {
							set("name", e.target.value);
							if (autoSlug) {
								set("slug", slugify(e.target.value));
							}
						}}
						required
						value={form.name}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="b-slug"
					>
						Slug
					</Label>
					<Input
						id="b-slug"
						onChange={(e) => {
							set("slug", e.target.value);
							setAutoSlug(false);
						}}
						placeholder="auto"
						value={form.slug}
					/>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<Label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="b-website"
				>
					Website
				</Label>
				<Input
					id="b-website"
					onChange={(e) => set("website", e.target.value)}
					placeholder="vercel.com"
					type="url"
					value={form.website}
				/>
			</div>
			<div className="flex flex-col gap-1">
				<Label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="b-desc"
				>
					Description
				</Label>
				<Input
					id="b-desc"
					onChange={(e) => set("description", e.target.value)}
					value={form.description}
				/>
			</div>
			<div className="flex items-center gap-2">
				<Checkbox
					checked={form.verified}
					id="b-verified"
					onCheckedChange={(checked) => set("verified", checked === true)}
				/>
				<Label className="font-normal" htmlFor="b-verified">
					Verified brand
				</Label>
			</div>
			<div className="flex justify-end gap-2 pt-2">
				<Button onClick={onCancel} type="button" variant="ghost">
					Cancel
				</Button>
				<Button disabled={saving} type="submit" variant="default">
					{saving ? "Saving…" : submitLabel}
				</Button>
			</div>
		</form>
	);
}

// ---------------------------------------------------------------------------
// AdminBrandsPage
// ---------------------------------------------------------------------------

export default function AdminBrandsPage() {
	const queryClient = useQueryClient();
	const [creating, setCreating] = useState(false);
	const [editing, setEditing] = useState<BrandRow | null>(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [uploadingId, setUploadingId] = useState<string | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<BrandRow | null>(null);
	const [bulkBusy, setBulkBusy] = useState(false);
	const { confirm, dialog: confirmDialog } = useConfirm();
	const fileInputRef = useRef<HTMLInputElement>(null);
	const uploadTargetRef = useRef<string | null>(null);

	const { data = [] } = useQuery({
		queryKey: BRANDS_QUERY_KEY,
		queryFn: () => fetchAdminBrandsAction(),
	});

	function invalidate() {
		queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY });
	}

	function patchCache(updater: (prev: BrandRow[]) => BrandRow[]) {
		queryClient.setQueryData<BrandRow[]>(BRANDS_QUERY_KEY, (prev) =>
			updater(prev ?? [])
		);
	}

	const grid = useDataGrid<BrandRow>({
		data,
		columns: BRAND_COLUMNS,
		rowHeight: "short",
		enableSearch: true,
		getRowId: (row) => row._id,
		onRowsDelete: async (rows) => {
			const ids = rows.map((r) => r._id);
			patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
			const result = await bulkDeleteBrandsAction(ids);
			if (!result.ok) {
				invalidate();
				toast.error(result.error ?? "Delete failed");
				return;
			}
			toast.success(
				`Deleted ${ids.length} brand${ids.length === 1 ? "" : "s"}`
			);
		},
	});

	const selectedRows = grid.table.getSelectedRowModel().rows;
	const selectedIds = selectedRows.map((r) => r.original._id);

	const handleCreate = async (values: BrandInput) => {
		setSaving(true);
		setError(null);
		const result = await createBrandAction(values);
		setSaving(false);
		if (!result.ok) {
			setError(result.error ?? "Failed");
			return;
		}
		setCreating(false);
		invalidate();
	};

	const handleUpdate = async (values: BrandInput) => {
		if (!editing) {
			return;
		}
		setSaving(true);
		setError(null);
		const result = await updateBrandAction(editing._id, values);
		setSaving(false);
		if (!result.ok) {
			setError(result.error ?? "Failed");
			return;
		}
		setEditing(null);
		invalidate();
	};

	const handleDelete = async () => {
		if (!deleteTarget) {
			return;
		}
		patchCache((prev) => prev.filter((r) => r._id !== deleteTarget._id));
		setDeleteTarget(null);
		const result = await deleteBrandAction(deleteTarget._id);
		if (!result.ok) {
			invalidate();
			toast.error(result.error ?? "Delete failed");
		}
	};

	const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const slug = uploadTargetRef.current;
		if (!(slug && e.target.files?.[0])) {
			return;
		}
		setUploadingId(slug);
		const form = new FormData();
		form.append("logo", e.target.files[0]);
		try {
			const resp = await fetch(`/api/brands/${slug}/logo`, {
				method: "POST",
				body: form,
			});
			if (!resp.ok) {
				const body = await resp.json();
				toast.error(body.error ?? "Upload failed");
			}
		} finally {
			setUploadingId(null);
			e.target.value = "";
			invalidate();
		}
	};

	const triggerLogoUpload = (slug: string) => {
		uploadTargetRef.current = slug;
		fileInputRef.current?.click();
	};

	async function doBulkDelete(ids: string[]) {
		patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
		const r = await bulkDeleteBrandsAction(ids);
		if (!r.ok) {
			invalidate();
			toast.error(r.error ?? "Failed");
			return;
		}
		toast.success(`Deleted ${ids.length} brand${ids.length === 1 ? "" : "s"}`);
	}

	async function doBulkVerify(ids: string[]) {
		patchCache((prev) =>
			prev.map((r) => (ids.includes(r._id) ? { ...r, verified: true } : r))
		);
		const r = await bulkVerifyBrandsAction(ids);
		if (!r.ok) {
			invalidate();
			toast.error(r.error ?? "Failed");
			return;
		}
		toast.success(`Verified ${ids.length} brand${ids.length === 1 ? "" : "s"}`);
	}

	async function handleBulkAction(action: "delete" | "verify") {
		if (!selectedIds.length) {
			return;
		}
		if (
			action === "delete" &&
			!(await confirm({
				title: `Delete ${selectedIds.length} publisher${selectedIds.length === 1 ? "" : "s"}?`,
				description:
					"The selected publishers are deleted permanently. This cannot be undone.",
				actionLabel: "Delete",
				destructive: true,
			}))
		) {
			return;
		}
		setBulkBusy(true);
		try {
			if (action === "delete") {
				await doBulkDelete(selectedIds);
			} else {
				await doBulkVerify(selectedIds);
			}
			grid.table.resetRowSelection();
		} catch (err) {
			invalidate();
			toast.error(
				err instanceof Error ? err.message : "An unexpected error occurred"
			);
		} finally {
			setBulkBusy(false);
		}
	}

	const contextMenuExtraItems = useCallback(
		(rowIndex: number | null) => {
			if (rowIndex === null) {
				return null;
			}
			const row = grid.table.getRowModel().rows[rowIndex]?.original;
			if (!row) {
				return null;
			}
			return (
				<>
					<DropdownMenuItem
						onClick={() => {
							setEditing(row);
							setError(null);
						}}
					>
						<PencilIcon className="mr-2 size-3.5" />
						Edit
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => triggerLogoUpload(row.slug)}>
						<UploadIcon className="mr-2 size-3.5" />
						{uploadingId === row.slug ? "Uploading…" : "Upload logo"}
					</DropdownMenuItem>
					{!row.verified && (
						<DropdownMenuItem
							onClick={async () => {
								patchCache((prev) =>
									prev.map((r) =>
										r._id === row._id ? { ...r, verified: true } : r
									)
								);
								const result = await updateBrandAction(row._id, {
									verified: true,
								});
								if (!result.ok) {
									invalidate();
									toast.error(result.error ?? "Failed to verify");
								}
							}}
						>
							<CheckIcon className="mr-2 size-3.5" />
							Verify brand
						</DropdownMenuItem>
					)}
					<DropdownMenuSeparator />
					<DropdownMenuItem
						onClick={() => setDeleteTarget(row)}
						variant="destructive"
					>
						<TrashIcon className="mr-2 size-3.5" />
						Delete
					</DropdownMenuItem>
				</>
			);
		},
		// biome-ignore lint/correctness/useExhaustiveDependencies: handlers are stable refs defined in component scope
		[grid.table, uploadingId, patchCache, invalidate, triggerLogoUpload]
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			{confirmDialog}
			<input
				accept="image/jpeg,image/png,image/webp"
				className="hidden"
				onChange={handleLogoUpload}
				ref={fileInputRef}
				type="file"
			/>

			<div className="flex items-center justify-between">
				<PageHeader title="Publishers" />
				<Button
					onClick={() => {
						setCreating(true);
						setError(null);
					}}
					size="sm"
					variant="default"
				>
					New brand
				</Button>
			</div>

			<div className="flex items-center gap-2">
				<DataGridFilterMenu table={grid.table} />
				<DataGridSortMenu table={grid.table} />
				<DataGridViewMenu table={grid.table} />
				{selectedIds.length > 0 && (
					<div className="ml-auto flex items-center gap-2" data-grid-action-bar>
						<span className="text-muted-foreground text-sm">
							{selectedIds.length} selected
						</span>
						<Button
							disabled={bulkBusy}
							onClick={() => handleBulkAction("verify")}
							size="sm"
							variant="outline"
						>
							Verify
						</Button>
						<Button
							disabled={bulkBusy}
							onClick={() => handleBulkAction("delete")}
							size="sm"
							variant="destructive"
						>
							Delete
						</Button>
					</div>
				)}
			</div>

			<DataGrid {...grid} contextMenuExtraItems={contextMenuExtraItems} fill />

			{/* Create dialog */}
			<Dialog
				onOpenChange={(open) => {
					if (!open) {
						setCreating(false);
					}
				}}
				open={creating}
			>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>New Brand</DialogTitle>
					</DialogHeader>
					<BrandForm
						error={error}
						initial={EMPTY_FORM}
						onCancel={() => setCreating(false)}
						onSubmit={handleCreate}
						saving={saving}
						submitLabel="Create"
					/>
				</DialogContent>
			</Dialog>

			{/* Edit dialog */}
			<Dialog
				onOpenChange={(open) => {
					if (!open) {
						setEditing(null);
					}
				}}
				open={editing !== null}
			>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Edit Brand</DialogTitle>
					</DialogHeader>
					{editing && (
						<BrandForm
							error={error}
							initial={{
								name: editing.name,
								slug: editing.slug,
								website: editing.website ?? "",
								description: editing.description ?? "",
								verified: editing.verified,
							}}
							onCancel={() => setEditing(null)}
							onSubmit={handleUpdate}
							saving={saving}
							submitLabel="Save"
						/>
					)}
				</DialogContent>
			</Dialog>

			{/* Delete dialog */}
			<Dialog
				onOpenChange={(open) => {
					if (!open) {
						setDeleteTarget(null);
					}
				}}
				open={deleteTarget !== null}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete brand</DialogTitle>
						<DialogDescription>
							Permanently delete <strong>{deleteTarget?.name}</strong>? This
							cannot be undone.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button onClick={() => setDeleteTarget(null)} variant="outline">
							Cancel
						</Button>
						<Button onClick={handleDelete} variant="destructive">
							Delete
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
