import { adminMiddleware } from "@/middleware/auth";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
	type BrandsApi,
	BrandsView,
} from "@updatenight/ui/components/admin/brands/brands-view";
import { runForEachId } from "@updatenight/ui/lib/admin/action-result";
import type { BrandInput, BrandRow } from "@updatenight/ui/lib/admin/brands";
import { slugify } from "@updatenight/ui/lib/admin/slugify";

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

// This app writes one brand per call, so the bulk actions run once per id.
const brandsApi: BrandsApi = {
	bulkDelete: (ids) =>
		runForEachId(ids, (id) => deleteBrand({ data: { id } }), "Delete failed"),
	bulkVerify: (ids) =>
		runForEachId(
			ids,
			(id) => updateBrand({ data: { id, verified: true } }),
			"Failed"
		),
	create: (input) => createBrand({ data: input }),
	fetchAll: () => fetchAdminBrands(),
	remove: (id) => deleteBrand({ data: { id } }),
	update: (id, patch) => updateBrand({ data: { id, ...patch } }),
};

function AdminBrands() {
	return (
		<BrandsView
			api={brandsApi}
			initialItems={Route.useLoaderData()}
			title="Brands"
		/>
	);
}
