"use server";

import type { CatalogEntryKind, UpdateRequestReason } from "@updatenight/types";
import { serverFetch } from "@/src/lib/server-api";

export async function submitUpdateRequest(data: {
	kind: CatalogEntryKind;
	slug: string;
	reasons: UpdateRequestReason[];
	comment: string;
}): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(
			`/api/entries/${encodeURIComponent(data.kind)}/${encodeURIComponent(data.slug)}/update-requests`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					reasons: data.reasons,
					comment: data.comment,
				}),
			}
		);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to submit request",
		};
	}
}
