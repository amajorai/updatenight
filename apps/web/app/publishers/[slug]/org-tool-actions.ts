"use server";

import {
	type ActionResult,
	fetchListOrEmpty,
	runAction,
	sendJson,
} from "@/src/lib/server-action";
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

/** The API path of an organization's tools, or of one of them. */
function orgToolsPath(orgId: string, orgToolId?: string): string {
	const base = `/api/organizations/${encodeURIComponent(orgId)}/tools`;
	return orgToolId ? `${base}/${encodeURIComponent(orgToolId)}` : base;
}

export async function fetchOrgToolsAction(
	orgId: string
): Promise<OrgToolRow[]> {
	return await fetchListOrEmpty<OrgToolRow>(orgToolsPath(orgId));
}

export async function addOrgToolAction(
	orgId: string,
	url: string,
	ownedByOrg: boolean
): Promise<ActionResult> {
	return await runAction("Failed to add tool.", () =>
		sendJson(orgToolsPath(orgId), "POST", { url, ownedByOrg })
	);
}

export async function deleteOrgToolAction(
	orgId: string,
	orgToolId: string
): Promise<ActionResult> {
	return await runAction("Failed to delete tool.", () =>
		serverFetch(orgToolsPath(orgId, orgToolId), { method: "DELETE" })
	);
}

export async function submitOrgToolPubliclyAction(
	orgId: string,
	orgToolId: string
): Promise<ActionResult> {
	return await runAction("Failed to submit.", () =>
		serverFetch(`${orgToolsPath(orgId, orgToolId)}/submit`, {
			method: "POST",
		})
	);
}
