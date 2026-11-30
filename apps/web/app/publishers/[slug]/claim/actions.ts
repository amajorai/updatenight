"use server";

import {
	type ActionResult,
	runAction,
	sendJson,
} from "@/src/lib/server-action";

export async function submitBrandClaimAction(
	brandSlug: string,
	orgId: string,
	note?: string
): Promise<ActionResult> {
	return await runAction("Failed to submit claim.", () =>
		sendJson(`/api/brands/${encodeURIComponent(brandSlug)}/claim`, "POST", {
			orgId,
			note,
		})
	);
}
