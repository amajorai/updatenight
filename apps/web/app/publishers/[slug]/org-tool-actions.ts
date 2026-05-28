"use server";

import { serverFetch } from "@/src/lib/server-api";

interface OrgToolRow {
	_id: string;
	createdAt: string;
	name?: string;
	ogImage?: string;
	ownedByOrg: boolean;
	status: string;
	submittedPublicly: boolean;
	tagline?: string;
	url: string;
}

export async function fetchOrgToolsAction(
	orgId: string
): Promise<OrgToolRow[]> {
	try {
		const tools = await serverFetch<OrgToolRow[]>(
			`/api/organizations/${encodeURIComponent(orgId)}/tools`
		);
		return tools;
	} catch {
		return [];
	}
}

export async function addOrgToolAction(
	orgId: string,
	url: string,
	ownedByOrg: boolean
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/organizations/${encodeURIComponent(orgId)}/tools`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ url, ownedByOrg }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to add tool.",
		};
	}
}

export async function deleteOrgToolAction(
	orgId: string,
	orgToolId: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(
			`/api/organizations/${encodeURIComponent(orgId)}/tools/${encodeURIComponent(orgToolId)}`,
			{ method: "DELETE" }
		);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to delete tool.",
		};
	}
}

export async function submitOrgToolPubliclyAction(
	orgId: string,
	orgToolId: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(
			`/api/organizations/${encodeURIComponent(orgId)}/tools/${encodeURIComponent(orgToolId)}/submit`,
			{ method: "POST" }
		);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to submit.",
		};
	}
}
