"use server";

interface BrandInput {
	description: string;
	name: string;
	slug: string;
	verified: boolean;
	website: string;
}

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

function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export async function fetchAdminBrandsAction(): Promise<BrandRow[]> {
	const { connectMongo, Brand, Entry } = await import("@updatenight/db");
	await connectMongo();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const rawBrands = (await Brand.find().sort({ name: 1 }).lean()) as any[];
	const brandIds = rawBrands.map((b) => b._id);
	const counts = await Entry.aggregate([
		{ $match: { brandId: { $in: brandIds } } },
		{ $group: { _id: "$brandId", count: { $sum: 1 } } },
	]);
	const countMap = new Map(
		counts.map((c) => [c._id.toString(), c.count as number])
	);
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
}

export async function createBrandAction(
	data: BrandInput
): Promise<{ error?: string; ok: boolean }> {
	try {
		const { connectMongo, Brand } = await import("@updatenight/db");
		await connectMongo();
		const slug = data.slug.trim() || slugify(data.name);
		const existing = await Brand.findOne({ slug });
		if (existing) {
			return { ok: false, error: "Slug already exists" };
		}
		await Brand.create({
			name: data.name.trim(),
			slug,
			website: data.website.trim() || undefined,
			description: data.description.trim() || undefined,
			verified: data.verified,
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Create failed",
		};
	}
}

export async function updateBrandAction(
	id: string,
	data: Partial<BrandInput>
): Promise<{ error?: string; ok: boolean }> {
	try {
		const { connectMongo, Brand } = await import("@updatenight/db");
		await connectMongo();
		const patch: Record<string, unknown> = {};
		if (data.name !== undefined) {
			patch.name = data.name.trim();
		}
		if (data.website !== undefined) {
			patch.website = data.website.trim() || undefined;
		}
		if (data.description !== undefined) {
			patch.description = data.description.trim() || undefined;
		}
		if (data.verified !== undefined) {
			patch.verified = data.verified;
		}
		await Brand.findByIdAndUpdate(id, { $set: patch });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Update failed",
		};
	}
}

export async function deleteBrandAction(
	id: string
): Promise<{ error?: string; ok: boolean }> {
	try {
		const { connectMongo, Brand } = await import("@updatenight/db");
		await connectMongo();
		await Brand.findByIdAndDelete(id);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Delete failed",
		};
	}
}

export async function bulkDeleteBrandsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Brand } = await import("@updatenight/db");
		await connectMongo();
		await Brand.deleteMany({ _id: { $in: ids } });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk delete failed",
		};
	}
}

export async function bulkVerifyBrandsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Brand } = await import("@updatenight/db");
		await connectMongo();
		await Brand.updateMany({ _id: { $in: ids } }, { $set: { verified: true } });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk verify failed",
		};
	}
}
