"use client";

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
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { CheckIcon, PencilIcon, TrashIcon, UploadIcon } from "lucide-react";
import {
	type ChangeEvent,
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import {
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
const RE_PROTOCOL = /^https?:\/\//;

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
	const [brands, setBrands] = useState<BrandRow[]>([]);
	const [loading, setLoading] = useState(true);
	const [creating, setCreating] = useState(false);
	const [editing, setEditing] = useState<BrandRow | null>(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [uploadingId, setUploadingId] = useState<string | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<BrandRow | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const uploadTargetRef = useRef<string | null>(null);

	const reload = useCallback(async () => {
		setLoading(true);
		try {
			const rows = await fetchAdminBrandsAction();
			setBrands(rows);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		reload();
	}, [reload]);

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
		await reload();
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
		await reload();
	};

	const handleDelete = async () => {
		if (!deleteTarget) {
			return;
		}
		await deleteBrandAction(deleteTarget._id);
		setDeleteTarget(null);
		await reload();
	};

	const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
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
				setError(body.error ?? "Upload failed");
			}
		} finally {
			setUploadingId(null);
			e.target.value = "";
			await reload();
		}
	};

	const triggerLogoUpload = (slug: string) => {
		uploadTargetRef.current = slug;
		fileInputRef.current?.click();
	};

	return (
		<div className="p-6">
			<div className="mb-6 flex items-center justify-between">
				<h1 className="font-semibold text-foreground text-xl">Brands</h1>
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

			<input
				accept="image/jpeg,image/png,image/webp"
				className="hidden"
				onChange={handleLogoUpload}
				ref={fileInputRef}
				type="file"
			/>

			<div className="overflow-x-auto rounded-md border border-foreground/10">
				<table className="w-full text-sm">
					<thead>
						<tr className="border-foreground/10 border-b text-foreground/50 text-xs">
							<th className="px-3 py-2 text-left font-medium">Logo</th>
							<th className="px-3 py-2 text-left font-medium">Name</th>
							<th className="px-3 py-2 text-left font-medium">Slug</th>
							<th className="px-3 py-2 text-left font-medium">Website</th>
							<th className="px-3 py-2 text-left font-medium">Verified</th>
							<th className="px-3 py-2 text-left font-medium">Entries</th>
							<th className="px-3 py-2 text-left font-medium">Actions</th>
						</tr>
					</thead>
					<tbody>
						{loading && (
							<tr>
								<td
									className="px-3 py-8 text-center text-foreground/40 text-sm"
									colSpan={7}
								>
									Loading…
								</td>
							</tr>
						)}
						{!loading && brands.length === 0 && (
							<tr>
								<td
									className="px-3 py-8 text-center text-foreground/40 text-sm"
									colSpan={7}
								>
									No brands yet.
								</td>
							</tr>
						)}
						{brands.map((brand) => (
							<tr
								className="border-foreground/10 border-b last:border-0 hover:bg-foreground/3"
								key={brand._id}
							>
								<td className="px-3 py-2">
									<button
										className="group relative"
										onClick={() => triggerLogoUpload(brand.slug)}
										title="Upload logo"
										type="button"
									>
										{brand.logo ? (
											// biome-ignore lint/performance/noImgElement: admin page with dynamic brand logo URLs
											<img
												alt={brand.name}
												className="size-7 rounded object-cover ring-1 ring-foreground/10 transition-opacity group-hover:opacity-60"
												height={28}
												src={brand.logo}
												width={28}
											/>
										) : (
											<div className="flex size-7 items-center justify-center rounded bg-foreground/10 font-medium text-foreground/40 text-xs transition-colors group-hover:bg-foreground/20">
												{brand.name[0]}
											</div>
										)}
										{uploadingId === brand.slug ? (
											<div className="absolute inset-0 flex items-center justify-center">
												<div className="size-3 animate-spin rounded-full border border-foreground/20 border-t-foreground/60" />
											</div>
										) : (
											<UploadIcon className="absolute -right-1 -bottom-1 size-3 rounded-full bg-background text-foreground/50 opacity-0 transition-opacity group-hover:opacity-100" />
										)}
									</button>
								</td>
								<td className="px-3 py-2 font-medium text-foreground">
									{brand.name}
								</td>
								<td className="px-3 py-2 font-mono text-foreground/50 text-xs">
									{brand.slug}
								</td>
								<td className="px-3 py-2 text-foreground/50">
									{brand.website ? (
										<a
											className="transition-colors hover:text-foreground"
											href={
												brand.website.startsWith("http")
													? brand.website
													: `https://${brand.website}`
											}
											rel="noopener noreferrer"
											target="_blank"
										>
											{brand.website.replace(RE_PROTOCOL, "")}
										</a>
									) : (
										"—"
									)}
								</td>
								<td className="px-3 py-2">
									{brand.verified && (
										<CheckIcon className="size-4 text-primary" />
									)}
								</td>
								<td className="px-3 py-2 text-foreground/50">
									{brand.entryCount}
								</td>
								<td className="px-3 py-2">
									<div className="flex items-center gap-1">
										<Button
											className="size-7 p-0"
											onClick={() => {
												setEditing(brand);
												setError(null);
											}}
											size="sm"
											variant="ghost"
										>
											<PencilIcon className="size-3.5" />
										</Button>
										<Button
											className="size-7 p-0 text-red-400 hover:bg-red-500/10 hover:text-red-300"
											onClick={() => setDeleteTarget(brand)}
											size="sm"
											variant="ghost"
										>
											<TrashIcon className="size-3.5" />
										</Button>
									</div>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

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
