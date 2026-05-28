"use server";

import { serverFetch } from "@/src/lib/server-api";

export async function submitUpdateRequest(data: {
	entryId: string;
	reasons: string[];
	comment: string;
}): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/update-requests", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to submit request",
		};
	}
}
