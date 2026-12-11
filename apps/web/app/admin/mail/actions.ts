"use server";

import { apiErrorText, referralApi } from "@/src/lib/referral/server";

// Every action here calls the API as the visitor. The API checks the admin
// role, and who may change which address, on each request.

export interface AdminMailRow {
	address: string | null;
	canEdit: boolean;
	destination: string | null;
	email: string;
	handle: string | null;
	name: string;
	userId: string;
	/** Whether Cloudflare has verified the destination; null when unknown. */
	verified: boolean | null;
}

export interface AdminMailList {
	cloudflareOk: boolean;
	domain: string;
	isOwner: boolean;
	rows: AdminMailRow[];
	viewerId: string;
}

export type AdminMailLoad =
	| { list: AdminMailList; state: "ready" }
	| { state: "error" }
	| { state: "off" };

export interface AdminMailResult {
	error?: string;
	ok: boolean;
}

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const BASE = "/api/admin/mail";

/** True when the server has the Cloudflare settings and the viewer is an admin. */
export async function adminMailEnabledAction(): Promise<boolean> {
	const answer = await referralApi(`${BASE}/status`);
	return (
		answer.status === 200 &&
		(answer.body as { configured?: unknown } | null)?.configured === true
	);
}

export async function fetchAdminMailAction(): Promise<AdminMailLoad> {
	const answer = await referralApi(BASE);
	if (answer.status === 503) {
		return { state: "off" };
	}
	const body = answer.body as Partial<AdminMailList> | null;
	if (answer.status !== 200 || !body || !Array.isArray(body.rows)) {
		return { state: "error" };
	}
	return {
		state: "ready",
		list: {
			cloudflareOk: body.cloudflareOk !== false,
			domain: typeof body.domain === "string" ? body.domain : "updatenight.com",
			isOwner: body.isOwner === true,
			rows: body.rows,
			viewerId: typeof body.viewerId === "string" ? body.viewerId : "",
		},
	};
}

export async function saveAdminMailAction(
	userId: string,
	handle: string,
	destination: string
): Promise<AdminMailResult> {
	if (typeof userId !== "string" || !OBJECT_ID.test(userId)) {
		return { ok: false, error: "That admin was not found." };
	}
	const answer = await referralApi(`${BASE}/${userId}`, {
		method: "PUT",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({
			handle: String(handle ?? ""),
			destination: String(destination ?? ""),
		}),
	});
	if (answer.status === 200) {
		return { ok: true };
	}
	return {
		ok: false,
		error: apiErrorText(answer.body) ?? "The address was not saved.",
	};
}

export async function removeAdminMailAction(
	userId: string
): Promise<AdminMailResult> {
	if (typeof userId !== "string" || !OBJECT_ID.test(userId)) {
		return { ok: false, error: "That admin was not found." };
	}
	const answer = await referralApi(`${BASE}/${userId}`, { method: "DELETE" });
	if (answer.status === 200) {
		return { ok: true };
	}
	return {
		ok: false,
		error: apiErrorText(answer.body) ?? "The address was not removed.",
	};
}
