"use server";

import { getSession } from "@updatenight/auth";
import { headers } from "next/headers";

export async function submitBrandClaimAction(
	brandId: string,
	orgId: string,
	note?: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		const requestHeaders = await headers();
		const session = await getSession(
			new Request("http://localhost", { headers: requestHeaders })
		);
		if (!session?.user) {
			return {
				ok: false,
				error: "You must be logged in to claim a publisher.",
			};
		}

		const { connectMongo, BrandClaim, Brand } = await import("@updatenight/db");
		await connectMongo();

		const brand = await Brand.findById(brandId);
		if (!brand) {
			return { ok: false, error: "Publisher not found." };
		}
		if (brand.orgId) {
			return { ok: false, error: "This publisher has already been claimed." };
		}

		const existing = await BrandClaim.findOne({
			brandId,
			orgId,
			status: "pending",
		});
		if (existing) {
			return {
				ok: false,
				error: "A pending claim for this publisher already exists.",
			};
		}

		await BrandClaim.create({
			brandId,
			orgId,
			userId: session.user.id,
			note: note?.trim() || undefined,
		});

		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to submit claim.",
		};
	}
}
