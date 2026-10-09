import { adminMiddleware } from "@/middleware/auth";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { CheckIcon, PencilIcon, TrashIcon, UploadIcon } from "lucide-react";
import * as React from "react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface BrandRow {
	_id: string;
	name: string;
	slug: string;
	logo?: string;
	website?: string;
	description?: string;
	verified: boolean;
	entryCount: number;
}

interface BrandInput {
	name: string;
	slug: string;
	website: string;
	description: string;
	verified: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

const EMPTY_FORM: BrandInput = { name: "", slug: "", website: "", description: "", verified: false };

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

const fetchAdminBrands = createServerFn({ method: "GET" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo, Brand, Entry } = await import("@updatenight/db");
	await connectMongo();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const rawBrands = await Brand.find().sort({ name: 1 }).lean() as any[];
	const brandIds = rawBrands.map((b) => b._id);
	const counts = await Entry.aggregate([
		{ $match: { brandId: { $in: brandIds } } },
		{ $group: { _id: "$brandId", count: { $sum: 1 } } },
	]);
	const countMap = new Map(counts.map((c) => [c._id.toString(), c.count as number]));
	return rawBrands.map((b) => ({
		_id: b._id.toString(),
		name: b.name,
		slug: b.slug,
		logo: b.logo,
		website: b.website,
		description: b.description,
		verified: b.verified,
		entryCount: countMap.get(b._id.toString()) ?? 0,
	})) as BrandRow[];
});

const createBrand = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: BrandInput) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Brand } = await import("@updatenight/db");
			await connectMongo();
			const slug = data.slug.trim() || slugify(data.name);
			const existing = await Brand.findOne({ slug });
			if (existing) return { ok: false, error: "Slug already exists" };
			await Brand.create({
				name: data.name.trim(),
				slug,
				website: data.website.trim() || undefined,
				description: data.description.trim() || undefined,
				verified: data.verified,
			});
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Create failed" };
		}
	});

const updateBrand = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string } & Partial<BrandInput>) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Brand } = await import("@updatenight/db");
			await connectMongo();
			const { id, ...rest } = data;
			const patch: Record<string, unknown> = {};
			if (rest.name !== undefined) patch.name = rest.name.trim();
			if (rest.website !== undefined) patch.website = rest.website.trim() || undefined;
			if (rest.description !== undefined) patch.description = rest.description.trim() || undefined;
			if (rest.verified !== undefined) patch.verified = rest.verified;
			await Brand.findByIdAndUpdate(id, { $set: patch });
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Update failed" };
		}
	});

const deleteBrand = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Brand } = await import("@updatenight/db");
			await connectMongo();
			await Brand.findByIdAndDelete(data.id);
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Delete failed" };
		}
	});

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/admin/brands")({
	loader: () => fetchAdminBrands(),
	component: AdminBrands,
});

// ---------------------------------------------------------------------------
// BrandForm
// ---------------------------------------------------------------------------

function BrandForm({
	initial,
	submitLabel,
	onSubmit,
	onCancel,
	error,
	saving,
}: {
	initial: BrandInput;
	submitLabel: string;
	onSubmit: (values: BrandInput) => Promise<void>;
	onCancel: () => void;
	error: string | null;
	saving: boolean;
}) {
	const [form, setForm] = React.useState<BrandInput>(initial);
	const [autoSlug, setAutoSlug] = React.useState(!initial.slug);

	function set<K extends keyof BrandInput>(key: K, value: BrandInput[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		await onSubmit(form);
	}

	return (
		<form className="space-y-4" onSubmit={handleSubmit}>
			{error && (
				<div className="rounded bg-red-500/10 px-3 py-2 text-red-400 text-sm">{error}</div>
			)}
			<div className="grid grid-cols-2 gap-4">
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="b-name">
						Name <span className="text-red-400">*</span>
					</Label>
					<Input
						id="b-name"
						onChange={(e) => {
							set("name", e.target.value);
							if (autoSlug) set("slug", slugify(e.target.value));
						}}
						required
						value={form.name}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="b-slug">Slug</Label>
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
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="b-website">Website</Label>
				<Input
					id="b-website"
					placeholder="vercel.com"
					type="url"
					value={form.website}
					onChange={(e) => set("website", e.target.value)}
				/>
			</div>
			<div className="flex flex-col gap-1">
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="b-desc">Description</Label>
				<Input
					id="b-desc"
					value={form.description}
					onChange={(e) => set("description", e.target.value)}
				/>
			</div>
			<div className="flex items-center gap-2">
				<Checkbox
					checked={form.verified}
					id="b-verified"
					onCheckedChange={(checked) => set("verified", checked === true)}
				/>
				<Label className="font-normal" htmlFor="b-verified">Verified brand</Label>
			</div>
			<div className="flex justify-end gap-2 pt-2">
				<Button onClick={onCancel} type="button" variant="ghost">Cancel</Button>
				<Button disabled={saving} type="submit" variant="default">
					{saving ? "Saving…" : submitLabel}
				</Button>
			</div>
		</form>
	);
}

// ---------------------------------------------------------------------------
// AdminBrands
// ---------------------------------------------------------------------------

function AdminBrands() {
	const loaderData = Route.useLoaderData();
	const [brands, setBrands] = React.useState<BrandRow[]>(loaderData);
	const [creating, setCreating] = React.useState(false);
	const [editing, setEditing] = React.useState<BrandRow | null>(null);
	const [saving, setSaving] = React.useState(false);
	const [error, setError] = React.useState<string | null>(null);
	const [uploadingId, setUploadingId] = React.useState<string | null>(null);
	const fileInputRef = React.useRef<HTMLInputElement>(null);
	const uploadTargetRef = React.useRef<string | null>(null);

	const reload = async () => {
		const rows = await fetchAdminBrands();
		setBrands(rows);
	};

	const handleCreate = async (values: BrandInput) => {
		setSaving(true);
		setError(null);
		const result = await createBrand({ data: values });
		setSaving(false);
		if (!result.ok) { setError(result.error ?? "Failed"); return; }
		setCreating(false);
		await reload();
	};

	const handleUpdate = async (values: BrandInput) => {
		if (!editing) return;
		setSaving(true);
		setError(null);
		const result = await updateBrand({ data: { id: editing._id, ...values } });
		setSaving(false);
		if (!result.ok) { setError(result.error ?? "Failed"); return; }
		setEditing(null);
		await reload();
	};

	const handleDelete = async (brand: BrandRow) => {
		if (!confirm(`Delete brand "${brand.name}"? This cannot be undone.`)) return;
		await deleteBrand({ data: { id: brand._id } });
		await reload();
	};

	const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const slug = uploadTargetRef.current;
		if (!slug || !e.target.files?.[0]) return;
		setUploadingId(slug);
		const form = new FormData();
		form.append("logo", e.target.files[0]);
		try {
			const resp = await fetch(`/api/brands/${slug}/logo`, { method: "POST", body: form });
			if (!resp.ok) {
				const body = await resp.json();
				alert(body.error ?? "Upload failed");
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
				<h1 className="font-semibold text-xl text-foreground">Brands</h1>
				<Button onClick={() => { setCreating(true); setError(null); }} variant="default" size="sm">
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
						{brands.map((brand) => (
							<tr className="border-foreground/10 border-b hover:bg-foreground/3 last:border-0" key={brand._id}>
								<td className="px-3 py-2">
									<button
										className="group relative"
										onClick={() => triggerLogoUpload(brand.slug)}
										title="Upload logo"
										type="button"
									>
										{brand.logo ? (
											<img
												alt={brand.name}
												className="size-7 rounded object-cover ring-1 ring-foreground/10 group-hover:opacity-60 transition-opacity"
												src={brand.logo}
											/>
										) : (
											<div className="flex size-7 items-center justify-center rounded bg-foreground/10 font-medium text-xs text-foreground/40 group-hover:bg-foreground/20 transition-colors">
												{brand.name[0]}
											</div>
										)}
										{uploadingId === brand.slug ? (
											<div className="absolute inset-0 flex items-center justify-center">
												<div className="size-3 animate-spin rounded-full border border-foreground/20 border-t-foreground/60" />
											</div>
										) : (
											<UploadIcon className="absolute -bottom-1 -right-1 size-3 rounded-full bg-background text-foreground/50 opacity-0 group-hover:opacity-100 transition-opacity" />
										)}
									</button>
								</td>
								<td className="px-3 py-2 font-medium text-foreground">{brand.name}</td>
								<td className="px-3 py-2 font-mono text-foreground/50 text-xs">{brand.slug}</td>
								<td className="px-3 py-2 text-foreground/50">
									{brand.website ? (
										<a
											className="hover:text-foreground transition-colors"
											href={brand.website.startsWith("http") ? brand.website : `https://${brand.website}`}
											rel="noopener noreferrer"
											target="_blank"
										>
											{brand.website.replace(/^https?:\/\//, "")}
										</a>
									) : "—"}
								</td>
								<td className="px-3 py-2">
									{brand.verified && <CheckIcon className="size-4 text-primary" />}
								</td>
								<td className="px-3 py-2 text-foreground/50">{brand.entryCount}</td>
								<td className="px-3 py-2">
									<div className="flex items-center gap-1">
										<Button
											onClick={() => { setEditing(brand); setError(null); }}
											size="sm"
											variant="ghost"
											className="size-7 p-0"
										>
											<PencilIcon className="size-3.5" />
										</Button>
										<Button
											className="size-7 p-0 text-red-400 hover:text-red-300 hover:bg-red-500/10"
											onClick={() => handleDelete(brand)}
											size="sm"
											variant="ghost"
										>
											<TrashIcon className="size-3.5" />
										</Button>
									</div>
								</td>
							</tr>
						))}
						{brands.length === 0 && (
							<tr>
								<td className="px-3 py-8 text-center text-foreground/40 text-sm" colSpan={7}>
									No brands yet.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			<Dialog onOpenChange={(open) => { if (!open) setCreating(false); }} open={creating}>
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

			<Dialog onOpenChange={(open) => { if (!open) setEditing(null); }} open={editing !== null}>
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
		</div>
	);
}
