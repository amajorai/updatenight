"use server";

import type { SponsorshipRow } from "@updatenight/ui/components/admin/sponsorships/sponsorships-columns";
import {
	type ActionResult,
	fetchListOrEmpty,
	runAction,
	sendJson,
} from "@/src/lib/server-action";

export async function fetchAdminSponsorshipsAction(): Promise<
	SponsorshipRow[]
> {
	return await fetchListOrEmpty<SponsorshipRow>("/api/admin/sponsorships");
}

export async function bulkApproveSponsorshipsAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk approve failed", () =>
		sendJson("/api/admin/sponsorships/bulk-approve", "POST", { ids })
	);
}

export async function linkSponsorToolAction(
	id: string,
	entryId: string
): Promise<ActionResult> {
	return await runAction("The tool was not linked.", () =>
		sendJson(`/api/admin/sponsorships/${encodeURIComponent(id)}/entry`, "PUT", {
			entryId,
		})
	);
}

export async function bulkCancelSponsorshipsAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk cancel failed", () =>
		sendJson("/api/admin/sponsorships/bulk-cancel", "POST", { ids })
	);
}
