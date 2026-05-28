"use server";

import { serverFetch } from "@/src/lib/server-api";

export async function submitBrandClaimAction(
	brandSlug: string,
	orgId: string,
	note?: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/brands/${encodeURIComponent(brandSlug)}/claim`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ orgId, note }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to submit claim.",
		};
	}
}
