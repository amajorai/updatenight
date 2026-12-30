"use server";

import { apiErrorText } from "@/src/lib/api-error";
import {
	type ActionResult,
	errorMessage,
	runAction,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

interface UserRow {
	banExpires?: string | null;
	banned: boolean;
	banReason?: string | null;
	createdAt: string;
	email: string;
	id: string;
	image?: string | null;
	name: string;
	role: string;
	username?: string;
}

interface SessionRow {
	createdAt: string;
	expiresAt: string;
	id: string;
	ipAddress?: string | null;
	token: string;
	userAgent?: string | null;
}

export async function fetchUsersAction(search?: string): Promise<UserRow[]> {
	try {
		const query = search ? `?q=${encodeURIComponent(search)}` : "";
		return await serverFetch<UserRow[]>(`/api/admin/users${query}`);
	} catch {
		return [];
	}
}

export async function createUserAction(
	email: string,
	password: string,
	name: string,
	role: string
): Promise<{ ok: boolean }> {
	await serverFetch("/api/admin/users", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ email, password, name, role }),
	});
	return { ok: true };
}

export async function setRoleAction(
	userId: string,
	role: string
): Promise<{ ok: boolean }> {
	await serverFetch(`/api/admin/users/${userId}/role`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ role }),
	});
	return { ok: true };
}

export async function banUserAction(
	userId: string,
	reason?: string,
	expiresInDays?: number
): Promise<{ ok: boolean }> {
	await serverFetch(`/api/admin/users/${userId}/ban`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ reason, expiresInDays }),
	});
	return { ok: true };
}

export async function unbanUserAction(
	userId: string
): Promise<{ ok: boolean }> {
	await serverFetch(`/api/admin/users/${userId}/unban`, {
		method: "POST",
	});
	return { ok: true };
}

export async function revokeAllSessionsAction(
	userId: string
): Promise<{ ok: boolean }> {
	await serverFetch(`/api/admin/users/${userId}/revoke-sessions`, {
		method: "POST",
	});
	return { ok: true };
}

/** Takes every two-step method off an account; the API keeps the reason. */
export async function resetTwoStepAction(
	userId: string,
	reason: string
): Promise<ActionResult> {
	return await runAction(
		"Failed to reset two-step sign-in",
		() =>
			sendJson(
				`/api/admin/two-step/${encodeURIComponent(userId)}/reset`,
				"POST",
				{ reason }
			),
		(error, fallback) => apiErrorText(error) ?? errorMessage(error, fallback)
	);
}

/** Why the API kept an account, in its own words. */
const keptReason = (error: unknown, fallback: string) =>
	apiErrorText(error) ?? errorMessage(error, fallback);

export async function removeUserAction(userId: string): Promise<ActionResult> {
	return await runAction(
		"Failed to delete user",
		() => serverFetch(`/api/admin/users/${userId}`, { method: "DELETE" }),
		keptReason
	);
}

export async function listSessionsAction(
	userId: string
): Promise<SessionRow[]> {
	try {
		return await serverFetch<SessionRow[]>(
			`/api/admin/users/${userId}/sessions`
		);
	} catch {
		return [];
	}
}

export async function revokeSessionAction(
	sessionToken: string
): Promise<{ ok: boolean }> {
	// backend only uses :sessionId, :id is unused, so pass sessionToken for both
	await serverFetch(`/api/admin/users/_/sessions/${sessionToken}`, {
		method: "DELETE",
	});
	return { ok: true };
}

export async function bulkDeleteUsersAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction(
		"Bulk delete failed",
		() => sendJson("/api/admin/users/bulk-delete", "POST", { ids }),
		keptReason
	);
}

export async function bulkUnbanUsersAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/users/bulk-unban", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk unban failed",
		};
	}
}
