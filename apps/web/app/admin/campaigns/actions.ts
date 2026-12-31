"use server";

import {
	type AdminCampaignRow,
	adminErrorMessage,
	type CampaignInput,
	unwrapItem,
	unwrapList,
} from "@/src/lib/deals-admin";
import {
	type ActionResult,
	runActionWith,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

type CampaignResult = ActionResult & { campaign?: AdminCampaignRow };

export async function fetchAdminCampaignsAction(): Promise<AdminCampaignRow[]> {
	try {
		const response = await serverFetch<unknown>("/api/admin/campaigns");
		return unwrapList<AdminCampaignRow>(response, "campaigns");
	} catch {
		return [];
	}
}

/** Sends the campaign and hands back the saved row when the API returns one. */
function saveCampaign(
	path: string,
	method: "PATCH" | "POST",
	data: Partial<CampaignInput>,
	fallback: string
): Promise<CampaignResult> {
	return runActionWith(
		fallback,
		async () => {
			const response = await sendJson<unknown>(path, method, data);
			const campaign = unwrapItem<AdminCampaignRow>(response, "campaign");
			return campaign ? { campaign } : {};
		},
		adminErrorMessage
	);
}

export async function createCampaignAction(
	data: CampaignInput
): Promise<CampaignResult> {
	return await saveCampaign(
		"/api/admin/campaigns",
		"POST",
		data,
		"Could not create the campaign."
	);
}

/** Saves the changed fields. A form nobody changed needs no request. */
export async function updateCampaignAction(
	id: string,
	data: Partial<CampaignInput>
): Promise<CampaignResult> {
	if (Object.keys(data).length === 0) {
		return { ok: true };
	}
	return await saveCampaign(
		`/api/admin/campaigns/${encodeURIComponent(id)}`,
		"PATCH",
		data,
		"Could not save the campaign."
	);
}
