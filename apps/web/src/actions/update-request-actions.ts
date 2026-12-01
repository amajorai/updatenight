"use server";

import type { CatalogEntryKind, UpdateRequestReason } from "@updatenight/types";
import {
	type ActionResult,
	runAction,
	sendJson,
} from "@/src/lib/server-action";

export async function submitUpdateRequest(data: {
	kind: CatalogEntryKind;
	slug: string;
	reasons: UpdateRequestReason[];
	comment: string;
}): Promise<ActionResult> {
	return await runAction("Failed to submit request", () =>
		sendJson(
			`/api/entries/${encodeURIComponent(data.kind)}/${encodeURIComponent(data.slug)}/update-requests`,
			"POST",
			{ reasons: data.reasons, comment: data.comment }
		)
	);
}
