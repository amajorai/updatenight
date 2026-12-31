import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { adminBrandPatchSchema } from "../lib/admin-content-schemas.ts";
import { unlinkEntriesOf } from "../lib/entry-maker-unlink.ts";
import { unlinkStoriesOf } from "../lib/outlet-brands.ts";
import { uniqueWrite } from "../lib/unique-write.ts";
import type { AppEnv } from "../types.ts";

/**
 * Admin routes of the brands: the list with the entry counts, the edit and
 * delete of one brand, and the bulk actions. Mounted under the admin router,
 * which checks the admin role.
 */
const adminBrands = new Hono<AppEnv>();

adminBrands.post(
	"/brands/bulk-delete",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Brand } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		// Their news stories lose the outlet, so the next sweep links them again.
		await unlinkStoriesOf(ids);
		await unlinkEntriesOf(ids);
		await Brand.deleteMany({ _id: { $in: ids } });
		return c.json({ ok: true });
	}
);

adminBrands.post(
	"/brands/bulk-verify",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Brand } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Brand.updateMany({ _id: { $in: ids } }, { verified: true });
		return c.json({ ok: true });
	}
);

adminBrands.get("/brands", async (c) => {
	const { Brand, Entry } = await import("@updatenight/db");
	const brands = await Brand.find({}).sort({ createdAt: -1 }).lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const brandIds = brands.map((b: any) => b._id);
	const counts = await Entry.aggregate([
		{ $match: { brandId: { $in: brandIds } } },
		{ $group: { _id: "$brandId", count: { $sum: 1 } } },
	]);
	const countMap = Object.fromEntries(
		// biome-ignore lint/suspicious/noExplicitAny: aggregate result
		counts.map((r: any) => [r._id?.toString(), r.count])
	);
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const result = brands.map((b: any) => ({
		...b,
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		entryCount: countMap[(b._id as any)?.toString()] ?? 0,
	}));
	return c.json(result);
});

adminBrands.patch(
	"/brands/:id",
	zValidator("json", adminBrandPatchSchema),
	async (c) => {
		const { Brand } = await import("@updatenight/db");
		const id = c.req.param("id");
		if (!Brand.base.isValidObjectId(id)) {
			return c.json({ error: "Not found" }, 404);
		}
		const saved = await uniqueWrite(() =>
			Brand.findByIdAndUpdate(id, { $set: c.req.valid("json") }, { new: true })
		);
		if (saved.taken) {
			return c.json({ error: "Slug already exists" }, 409);
		}
		const brand = saved.value;
		if (!brand) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(brand);
	}
);

adminBrands.delete("/brands/:id", async (c) => {
	const { Brand } = await import("@updatenight/db");
	const id = c.req.param("id");
	if (!Brand.base.isValidObjectId(id)) {
		return c.json({ error: "Not found" }, 404);
	}
	await unlinkStoriesOf([id]);
	await unlinkEntriesOf([id]);
	await Brand.findByIdAndDelete(id);
	return c.json({ ok: true });
});

export { adminBrands };
