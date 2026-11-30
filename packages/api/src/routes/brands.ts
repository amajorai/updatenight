import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { ENTRY_LIST_FIELDS } from "../lib/entry-list-query.ts";
import {
	deleteR2ObjectQuietly,
	newImageKey,
	openPublicR2Bucket,
	putR2File,
	readImageUpload,
} from "../lib/r2-storage.ts";
import {
	requireRoleMiddleware,
	requireUserMiddleware,
} from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { assertOrgMember } from "./organizations.ts";

const LOGO_RULES = {
	maxBytes: 2 * 1024 * 1024,
	tooLarge: "File too large",
	wrongType: "Invalid file type",
};

const brands = new Hono<AppEnv>();

/** Fields the public brand list carries (read by the web listing pages). */
export const BRAND_LIST_FIELDS = "name slug logo verified description";

// GET /brands — list all brands
brands.get("/", async (c) => {
	const { connectMongo, Brand } = await import("@updatenight/db");
	await connectMongo();
	const all = await Brand.find()
		.select(BRAND_LIST_FIELDS)
		.sort({ name: 1 })
		.lean();
	return c.json(all);
});

// GET /brands/by-id/:id — brand lookup by MongoDB _id (used by web RSCs)
brands.get("/by-id/:id", async (c) => {
	const { connectMongo, Brand } = await import("@updatenight/db");
	await connectMongo();
	const { id } = c.req.param();
	const brand = await Brand.findById(id).lean();
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json(brand);
});

// GET /brands/:slug — brand detail + entry count
brands.get("/:slug", async (c) => {
	const { connectMongo, Brand, Entry } = await import("@updatenight/db");
	await connectMongo();
	const { slug } = c.req.param();
	const brand = await Brand.findOne({ slug }).lean();
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}
	const entryCount = await Entry.countDocuments({
		brandId: (brand as { _id: unknown })._id,
		status: "published",
	});
	return c.json({ ...brand, entryCount });
});

// GET /brands/:slug/entries — all published entries for a brand
brands.get("/:slug/entries", async (c) => {
	const { connectMongo, Brand, Entry } = await import("@updatenight/db");
	await connectMongo();
	const { slug } = c.req.param();
	const brand = await Brand.findOne({ slug }).lean();
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}
	const entries = await Entry.find({
		brandId: (brand as { _id: unknown })._id,
		status: "published",
	})
		.select(ENTRY_LIST_FIELDS)
		.sort({ publishedAt: -1 })
		.lean();
	return c.json(entries);
});

// POST /brands/:slug/claim — authenticated user submits a brand ownership claim
brands.post("/:slug/claim", requireUserMiddleware(), async (c) => {
	const user = c.get("user") as { id: string };
	const { slug } = c.req.param();
	const body = (await c.req.json().catch(() => ({}))) as {
		orgId?: string;
		note?: string;
	};
	if (
		typeof body.orgId !== "string" ||
		body.orgId.length > 200 ||
		(body.note !== undefined &&
			(typeof body.note !== "string" || body.note.length > 2000))
	) {
		return c.json({ error: "orgId is required" }, 400);
	}
	const member = await assertOrgMember(user.id, body.orgId);
	if (!(member && ["owner", "admin"].includes(member.role))) {
		return c.json({ error: "Forbidden" }, 403);
	}
	const { connectMongo, Brand, BrandClaim } = await import("@updatenight/db");
	await connectMongo();
	const brand = await Brand.findOne({ slug });
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}
	if ((brand as { orgId?: string }).orgId) {
		return c.json({ error: "This publisher has already been claimed." }, 409);
	}
	const existing = await BrandClaim.findOne({
		brandId: brand._id,
		orgId: body.orgId,
		status: "pending",
	});
	if (existing) {
		return c.json(
			{ error: "A pending claim for this publisher already exists." },
			409
		);
	}
	await BrandClaim.create({
		brandId: brand._id,
		orgId: body.orgId,
		userId: user.id,
		note: body.note?.trim() || undefined,
	});
	return c.json({ ok: true }, 201);
});

// All mutating routes require admin
brands.use("/", requireUserMiddleware(), requireRoleMiddleware("admin"));
brands.use("/:slug", requireUserMiddleware(), requireRoleMiddleware("admin"));
brands.use("/:slug/*", requireUserMiddleware(), requireRoleMiddleware("admin"));

// Treat empty-string optional fields as "not provided" so the admin UI
// (which always submits every field) can create/update with blank URL inputs.
const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);
const optionalUrl = z.preprocess(emptyToUndefined, z.string().url().optional());

// POST /brands — create brand
brands.post(
	"/",
	zValidator(
		"json",
		z.object({
			name: z.string().min(1).max(100),
			slug: z
				.string()
				.min(1)
				.max(100)
				.regex(/^[a-z0-9-]+$/),
			website: optionalUrl,
			logo: optionalUrl,
			description: z.string().max(500).optional(),
			verified: z.boolean().optional(),
		})
	),
	async (c) => {
		const body = c.req.valid("json");
		const { connectMongo, Brand } = await import("@updatenight/db");
		await connectMongo();
		const existing = await Brand.findOne({ slug: body.slug });
		if (existing) {
			return c.json({ error: "Slug already exists" }, 409);
		}
		const brand = await Brand.create(body);
		return c.json(brand, 201);
	}
);

// PATCH /brands/:slug — update brand
brands.patch(
	"/:slug",
	zValidator(
		"json",
		z.object({
			name: z.string().min(1).max(100).optional(),
			website: z.preprocess(
				emptyToUndefined,
				z.string().url().optional().nullable()
			),
			logo: z.preprocess(
				emptyToUndefined,
				z.string().url().optional().nullable()
			),
			description: z.string().max(500).optional().nullable(),
			verified: z.boolean().optional(),
		})
	),
	async (c) => {
		const body = c.req.valid("json");
		const { connectMongo, Brand } = await import("@updatenight/db");
		await connectMongo();
		const { slug } = c.req.param();
		const brand = await Brand.findOneAndUpdate(
			{ slug },
			{ $set: body },
			{ new: true }
		);
		if (!brand) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(brand);
	}
);

// DELETE /brands/:slug — delete brand
brands.delete("/:slug", async (c) => {
	const { connectMongo, Brand } = await import("@updatenight/db");
	await connectMongo();
	const { slug } = c.req.param();
	const brand = await Brand.findOneAndDelete({ slug });
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json({ ok: true });
});

// POST /brands/:slug/logo — upload logo to R2
brands.post("/:slug/logo", async (c) => {
	const { env } = await import("@updatenight/env/server");
	const storage = openPublicR2Bucket(env);
	if (!storage) {
		return c.json({ error: "Storage not configured" }, 503);
	}

	const { connectMongo, Brand } = await import("@updatenight/db");
	await connectMongo();
	const { slug } = c.req.param();
	const brand = await Brand.findOne({ slug });
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}

	const upload = readImageUpload(await c.req.formData(), "logo", LOGO_RULES);
	if ("error" in upload) {
		return c.json({ error: upload.error }, 400);
	}

	const key = newImageKey(`brand-logos/${brand._id}`, upload.file);
	const stored = await putR2File(
		storage,
		key,
		upload.file,
		"[brands] logo upload"
	);
	if (!stored) {
		return c.json({ error: "Upload failed" }, 502);
	}

	// Delete the old logo only when it is a stored brand logo. The logo field
	// takes any URL, so it must not point the delete at avatars or other
	// files. Older uploads sit directly in brand-logos/, so the check is the
	// folder, not the folder of this brand.
	const prefix = `${storage.publicUrl}/`;
	const oldKey = brand.logo?.startsWith(prefix)
		? brand.logo.slice(prefix.length)
		: null;
	if (oldKey?.startsWith("brand-logos/")) {
		await deleteR2ObjectQuietly(storage, oldKey);
	}

	const logoUrl = `${storage.publicUrl}/${key}`;
	await Brand.findByIdAndUpdate(brand._id, { $set: { logo: logoUrl } });
	return c.json({ logo: logoUrl });
});

export { brands };
