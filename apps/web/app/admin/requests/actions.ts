"use server";

import { serverFetch } from "@/src/lib/server-api";

export async function markToolRequestReviewedAction(id: string): Promise<void> {
	await serverFetch(`/api/tool-requests/admin/${id}/reviewed`, {
		method: "POST",
	});
}

export async function bulkMarkReviewedAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/tool-requests/admin/bulk-reviewed", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk update failed",
		};
	}
}

export async function bulkDeleteRequestsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/tool-requests/admin/bulk-delete", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk delete failed",
		};
	}
}
