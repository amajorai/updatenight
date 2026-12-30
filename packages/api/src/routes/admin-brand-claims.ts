// Teams that say a publisher is theirs.
// Mounted in admin.ts, behind its guard: admins only.

import { Hono } from "hono";
import { givePublisher } from "../lib/publisher-teams.ts";
import type { AppEnv } from "../types.ts";
import { assertOrgMember } from "./organizations.ts";

const admin = new Hono<AppEnv>();

admin.get("/brand-claims", async (c) => {
	const { BrandClaim, Brand } = await import("@updatenight/db");
	const claims = await BrandClaim.find({}).sort({ createdAt: -1 }).lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const brandIds = claims.map((cl: any) => cl.brandId);
	const brands = await Brand.find({ _id: { $in: brandIds } })
		.select("name slug")
		.lean();
	const brandMap = Object.fromEntries(
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		brands.map((b: any) => [b._id.toString(), b])
	);
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const result = claims.map((cl: any) => {
		const brand = brandMap[String(cl.brandId)] ?? null;
		return {
			...cl,
			brand,
			// Null when the publisher was deleted since.
			brandName: brand?.name ?? null,
			brandSlug: brand?.slug ?? null,
		};
	});
	return c.json(result);
});

admin.post("/brand-claims/:id/approve", async (c) => {
	const { BrandClaim } = await import("@updatenight/db");
	const id = c.req.param("id");
	const claim = await BrandClaim.findById(id);
	if (!claim) {
		return c.json({ error: "Not found" }, 404);
	}
	if (claim.status !== "pending") {
		return c.json({ error: "Claim is not pending" }, 409);
	}
	const member = await assertOrgMember(claim.userId, claim.orgId);
	if (!(member && ["owner", "admin"].includes(member.role))) {
		return c.json(
			{ error: "Claimant no longer manages this organization" },
			403
		);
	}
	// A conditional ownership write prevents historical competing claims from
	// transferring a publisher that has already been assigned.
	if (!(await givePublisher(claim.brandId, claim.orgId))) {
		return c.json({ error: "Publisher is missing or already claimed" }, 409);
	}
	await BrandClaim.findOneAndUpdate(
		{ _id: id, status: "pending" },
		{ status: "approved" }
	);
	return c.json({ ok: true });
});

admin.post("/brand-claims/:id/reject", async (c) => {
	const { BrandClaim } = await import("@updatenight/db");
	const id = c.req.param("id");
	// Only a claim nobody decided yet: an approved one gave the publisher away.
	const claim = await BrandClaim.findOneAndUpdate(
		{ _id: id, status: "pending" },
		{ status: "rejected" },
		{ new: true }
	);
	if (!claim) {
		return (await BrandClaim.findById(id))
			? c.json({ error: "Claim is not pending" }, 409)
			: c.json({ error: "Not found" }, 404);
	}
	return c.json(claim);
});

export { admin as adminBrandClaims };
