"use server";

import {
	type ActionResult,
	runAction,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

export async function markToolRequestReviewedAction(id: string): Promise<void> {
	await serverFetch(`/api/tool-requests/admin/${id}/reviewed`, {
		method: "POST",
	});
}

export async function bulkMarkReviewedAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk update failed", () =>
		sendJson("/api/tool-requests/admin/bulk-reviewed", "POST", { ids })
	);
}

export async function bulkDeleteRequestsAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk delete failed", () =>
		sendJson("/api/tool-requests/admin/bulk-delete", "POST", { ids })
	);
}
