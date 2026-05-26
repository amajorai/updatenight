"use server";

import { getSession } from "@updatenight/auth";
import { headers } from "next/headers";

async function requireAdmin() {
	const requestHeaders = await headers();
	const session = await getSession(
		new Request("http://localhost", { headers: requestHeaders })
	);
	const role = (session?.user as { role?: string })?.role ?? "user";
	if (role !== "admin") {
		throw new Error("Forbidden");
	}
}

export interface BrandClaimRow {
	_id: string;
	brandId: string;
	brandName: string;
	brandSlug: string;
	createdAt: string;
	note?: string;
	orgId: string;
	status: string;
	userId: string;
}

export async function fetchBrandClaimsAction(): Promise<BrandClaimRow[]> {
	await requireAdmin();
	const { connectMongo, BrandClaim, Brand } = await import("@updatenight/db");
	await connectMongo();
	const claims = (await BrandClaim.find()
		.sort({ createdAt: -1 })
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		.lean()) as any[];
	const brandIds = [...new Set(claims.map((c) => c.brandId.toString()))];
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const brands = (await Brand.find({ _id: { $in: brandIds } }).lean()) as any[];
	const brandMap = new Map(
		brands.map((b) => [b._id.toString(), { name: b.name, slug: b.slug }])
	);
	return claims.map((c) => {
		const brand = brandMap.get(c.brandId.toString());
		return {
			_id: c._id.toString(),
			brandId: c.brandId.toString(),
			brandName: brand?.name ?? "Unknown",
			brandSlug: brand?.slug ?? "",
			orgId: c.orgId,
			userId: c.userId,
			status: c.status,
			note: c.note,
			createdAt: new Date(c.createdAt).toISOString(),
		};
	});
}

export async function approveClaimAction(
	claimId: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await requireAdmin();
		const { connectMongo, BrandClaim, Brand } = await import("@updatenight/db");
		await connectMongo();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const claim = (await BrandClaim.findById(claimId).lean()) as any;
		if (!claim) {
			return { ok: false, error: "Claim not found." };
		}
		await Promise.all([
			Brand.findByIdAndUpdate(claim.brandId, {
				$set: { orgId: claim.orgId, verified: true },
			}),
			BrandClaim.findByIdAndUpdate(claimId, { $set: { status: "approved" } }),
		]);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Approve failed.",
		};
	}
}

export async function rejectClaimAction(
	claimId: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await requireAdmin();
		const { connectMongo, BrandClaim } = await import("@updatenight/db");
		await connectMongo();
		await BrandClaim.findByIdAndUpdate(claimId, {
			$set: { status: "rejected" },
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Reject failed.",
		};
	}
}
