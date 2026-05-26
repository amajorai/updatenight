"use server";

import type { SponsorshipRow } from "./sponsorships-client";

export async function fetchAdminSponsorshipsAction(): Promise<
	SponsorshipRow[]
> {
	const { connectMongo, Sponsorship } = await import("@updatenight/db");
	await connectMongo();
	const rows = (await Sponsorship.find()
		.sort({ createdAt: -1 })
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		.lean()) as any[];
	return rows.map((s) => ({
		_id: s._id.toString(),
		slot: s.slot ?? "",
		status: s.status ?? "pending",
		companyName: s.companyName,
		websiteUrl: s.websiteUrl,
		startsAt: s.startsAt?.toISOString(),
		endsAt: s.endsAt?.toISOString(),
		polarSubscriptionId: s.polarSubscriptionId,
		polarOrderId: s.polarOrderId,
	}));
}

export async function bulkApproveSponsorshipsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Sponsorship } = await import("@updatenight/db");
		await connectMongo();
		await Sponsorship.updateMany(
			{ _id: { $in: ids } },
			{ $set: { status: "active" } }
		);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk approve failed",
		};
	}
}

export async function bulkCancelSponsorshipsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Sponsorship } = await import("@updatenight/db");
		await connectMongo();
		await Sponsorship.updateMany(
			{ _id: { $in: ids } },
			{ $set: { status: "canceled" } }
		);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk cancel failed",
		};
	}
}
