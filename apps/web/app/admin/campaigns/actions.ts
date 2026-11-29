"use server";

import {
	type AdminCampaignRow,
	adminErrorMessage,
	type CampaignInput,
	unwrapItem,
	unwrapList,
} from "@/src/lib/deals-admin";
import { serverFetch } from "@/src/lib/server-api";

export async function fetchAdminCampaignsAction(): Promise<AdminCampaignRow[]> {
	try {
		const response = await serverFetch<unknown>("/api/admin/campaigns");
		return unwrapList<AdminCampaignRow>(response, "campaigns");
	} catch {
		return [];
	}
}

export async function createCampaignAction(
	data: CampaignInput
): Promise<{ campaign?: AdminCampaignRow; error?: string; ok: boolean }> {
	try {
		const response = await serverFetch<unknown>("/api/admin/campaigns", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		});
		const campaign = unwrapItem<AdminCampaignRow>(response, "campaign");
		return { ok: true, ...(campaign ? { campaign } : {}) };
	} catch (error) {
		return {
			ok: false,
			error: adminErrorMessage(error, "Could not create the campaign."),
		};
	}
}

export async function updateCampaignAction(
	id: string,
	data: CampaignInput
): Promise<{ campaign?: AdminCampaignRow; error?: string; ok: boolean }> {
	try {
		const response = await serverFetch<unknown>(
			`/api/admin/campaigns/${encodeURIComponent(id)}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(data),
			}
		);
		const campaign = unwrapItem<AdminCampaignRow>(response, "campaign");
		return { ok: true, ...(campaign ? { campaign } : {}) };
	} catch (error) {
		return {
			ok: false,
			error: adminErrorMessage(error, "Could not save the campaign."),
		};
	}
}
