import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import {
	ENTRY_BRAND_FIELDS,
	type EntryBrandRow,
	withEntryBrandsFrom,
} from "../lib/entry-brands.ts";
import { ENTRY_LIST_FIELDS } from "../lib/entry-list-query.ts";
import { unlinkEntriesOf } from "../lib/entry-maker-unlink.ts";
import { newsPage, newsPageParams, PUBLISHED_NEWS } from "../lib/news-list.ts";
import { OUTLET_FIELDS, type OutletBrandRow } from "../lib/news-outlets.ts";
import {
	isEmptyOutlet,
	listNewsOutlets,
	publishedStoryCount,
	unlinkStoriesOf,
} from "../lib/outlet-brands.ts";
import { isClaimed, withoutDeletedTeam } from "../lib/publisher-teams.ts";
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

// What the linker stores about an outlet stays out of the public answers.
const PUBLIC_BRAND = "-outletKey -createdFrom";

// A brand the news linker made for an outlet makes no tool.
const TOOL_MAKERS = { createdFrom: { $ne: "news" } };

// GET /brands lists all brands. `kind=makers` leaves out the publishers that
// exist only as a news outlet; `kind=outlets` lists the news outlets with
// `newsCount`, most stories first. Without `kind` every brand is listed, as
// the sitemap and older clients expect.
brands.get(
	"/",
	zValidator(
		"query",
		z.object({ kind: z.enum(["makers", "outlets"]).optional() })
	),
	async (c) => {
		const { kind } = c.req.valid("query");
		if (kind === "outlets") {
			return c.json(await listNewsOutlets(BRAND_LIST_FIELDS));
		}
		const { Brand } = await connectedDb();
		const all = await Brand.find(kind === "makers" ? TOOL_MAKERS : {})
			.select(BRAND_LIST_FIELDS)
			.sort({ name: 1 })
			.lean();
		return c.json(all);
	}
);

// GET /brands/by-id/:id — brand lookup by MongoDB _id (used by web RSCs)
brands.get("/by-id/:id", async (c) => {
	const { Brand } = await connectedDb();
	const { id } = c.req.param();
	const brand = await Brand.findById(id).select(PUBLIC_BRAND).lean();
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json(brand);
});

// GET /brands/by-org/:orgId lists the publisher pages a team runs, for its
// members. An organization is the team behind a publisher: an approved claim
// points the publisher's orgId at it.
brands.get("/by-org/:orgId", requireUserMiddleware(), async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId } = c.req.param();
	if (!(await assertOrgMember(user.id, orgId))) {
		return c.json({ error: "Forbidden" }, 403);
	}
	const { Brand } = await connectedDb();
	const pages = await Brand.find({ orgId })
		.select(`${BRAND_LIST_FIELDS} website verifiedDomain`)
		.sort({ name: 1 })
		.lean();
	return c.json(pages);
});

// GET /brands/:slug answers the brand with its published entry and news
// story counts. An outlet the news linker made has a profile only while it
// has something public on it: with no published story or entry, and no team
// that claimed it, it answers 404, as the sitemap leaves it out. A brand whose
// team was deleted is shown as free, so its page offers the claim again.
brands.get("/:slug", async (c) => {
	const { Brand, Entry } = await connectedDb();
	const { slug } = c.req.param();
	const found = (await Brand.findOne({ slug }).select("-outletKey").lean()) as
		| (Record<string, unknown> & { _id: unknown })
		| null;
	if (!found) {
		return c.json({ error: "Not found" }, 404);
	}
	const { createdFrom, ...brand } = await withoutDeletedTeam(found);
	const [entryCount, newsCount] = await Promise.all([
		Entry.countDocuments({ brandId: brand._id, status: "published" }),
		publishedStoryCount(brand._id),
	]);
	if (
		isEmptyOutlet({ createdFrom, orgId: brand.orgId }, entryCount, newsCount)
	) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json({ ...brand, entryCount, newsCount });
});

// GET /brands/:slug/entries answers all published entries of a brand
brands.get("/:slug/entries", async (c) => {
	const { Brand, Entry } = await connectedDb();
	const { slug } = c.req.param();
	const brand = (await Brand.findOne({ slug })
		.select(ENTRY_BRAND_FIELDS)
		.lean()) as EntryBrandRow | null;
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}
	const entries = (await Entry.find({
		brandId: brand._id,
		status: "published",
	})
		.select(ENTRY_LIST_FIELDS)
		.sort({ publishedAt: -1 })
		.lean()) as Record<string, unknown>[];
	// Every entry here is made by this brand, so the brand in hand is the
	// maker of all of them.
	return c.json(withEntryBrandsFrom(entries, [brand]));
});

// GET /brands/:slug/news answers the published stories of a brand that is a
// news outlet, newest first, in the shape of the news list
brands.get(
	"/:slug/news",
	zValidator("query", z.object(newsPageParams(24))),
	async (c) => {
		const { Brand } = await connectedDb();
		const { slug } = c.req.param();
		const brand = (await Brand.findOne({ slug })
			.select(OUTLET_FIELDS)
			.lean()) as OutletBrandRow | null;
		if (!brand) {
			return c.json({ error: "Not found" }, 404);
		}
		// Every story here has this brand as its outlet, so the brand in hand
		// answers for all of them.
		return c.json(
			await newsPage(
				{ ...PUBLISHED_NEWS, brandId: brand._id },
				c.req.valid("query"),
				{ outletBrands: [brand] }
			)
		);
	}
);

const CLAIM_IS_PENDING = "A pending claim for this publisher already exists.";

const managesTeam = (member: { role: string } | null) =>
	member?.role === "owner" || member?.role === "admin";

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
	if (!managesTeam(member)) {
		return c.json(
			{ error: "Only an owner or an admin of the team can claim a page." },
			403
		);
	}
	const { Brand, BrandClaim } = await connectedDb();
	const brand = await Brand.findOne({ slug });
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}
	if (await isClaimed(brand as { orgId?: string })) {
		return c.json({ error: "This publisher has already been claimed." }, 409);
	}
	const note = body.note?.trim() || undefined;
	const existing = await BrandClaim.findOne({
		brandId: brand._id,
		orgId: body.orgId,
		status: "pending",
	});
	if (existing) {
		// A claim is approved for the person who made it. When they no longer
		// manage the team nobody can approve it, so a colleague takes it over.
		const claimant = await assertOrgMember(existing.userId, body.orgId);
		const takenOver =
			!managesTeam(claimant) &&
			(await BrandClaim.findOneAndUpdate(
				{ _id: existing._id, status: "pending", userId: existing.userId },
				note
					? { $set: { note, userId: user.id } }
					: { $set: { userId: user.id }, $unset: { note: 1 } }
			));
		if (takenOver) {
			return c.json({ ok: true }, 201);
		}
		return c.json({ error: CLAIM_IS_PENDING }, 409);
	}
	const created = await BrandClaim.create({
		brandId: brand._id,
		orgId: body.orgId,
		userId: user.id,
		note,
	});
	// Claims at the same moment can all find none, so look again: the first
	// one stays.
	const [first] = await BrandClaim.find({
		brandId: brand._id,
		orgId: body.orgId,
		status: "pending",
	})
		.sort({ createdAt: 1, _id: 1 })
		.limit(1)
		.select("_id")
		.lean();
	if (first && String(first._id) !== String(created._id)) {
		await BrandClaim.deleteOne({ _id: created._id });
		return c.json({ error: CLAIM_IS_PENDING }, 409);
	}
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
		const { Brand } = await connectedDb();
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
		const { Brand } = await connectedDb();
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

// DELETE /brands/:slug deletes the brand. Its news stories lose the outlet
// and its entries the maker first: if the delete then fails, the brand is still
// there and the next sweeps link them to it again.
brands.delete("/:slug", async (c) => {
	const { Brand } = await connectedDb();
	const { slug } = c.req.param();
	const brand = await Brand.findOne({ slug });
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}
	await unlinkStoriesOf([brand._id]);
	await unlinkEntriesOf([brand._id]);
	await Brand.deleteOne({ _id: brand._id });
	return c.json({ ok: true });
});

// POST /brands/:slug/logo — upload logo to R2
brands.post("/:slug/logo", async (c) => {
	const { env } = await import("@updatenight/env/server");
	const storage = openPublicR2Bucket(env);
	if (!storage) {
		return c.json({ error: "Storage not configured" }, 503);
	}

	const { Brand } = await connectedDb();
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
