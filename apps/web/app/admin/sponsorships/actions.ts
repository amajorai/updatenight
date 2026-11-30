"use server";

import type { SponsorshipRow } from "@updatenight/ui/components/admin/sponsorships/sponsorships-columns";
import { serverFetch } from "@/src/lib/server-api";

export async function fetchAdminSponsorshipsAction(): Promise<
	SponsorshipRow[]
> {
	try {
		return await serverFetch<SponsorshipRow[]>("/api/admin/sponsorships");
	} catch {
		return [];
	}
}

export async function bulkApproveSponsorshipsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/sponsorships/bulk-approve", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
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
		await serverFetch("/api/admin/sponsorships/bulk-cancel", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk cancel failed",
		};
	}
}
