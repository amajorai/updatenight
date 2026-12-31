"use server";

import {
	type ActionResult,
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

// The longest ban with an end that the API takes: ten years.
const BAN_DAYS_MAX = 3650;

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
): Promise<ActionResult> {
	return await runAction("Failed to create user", () =>
		sendJson("/api/admin/users", "POST", { email, password, name, role })
	);
}

export async function setRoleAction(
	userId: string,
	role: string
): Promise<ActionResult> {
	return await runAction("Failed to update role", () =>
		sendJson(`/api/admin/users/${userId}/role`, "PATCH", { role })
	);
}

export async function banUserAction(
	userId: string,
	reason?: string,
	expiresInDays?: number
): Promise<ActionResult> {
	if (
		expiresInDays !== undefined &&
		!(
			Number.isInteger(expiresInDays) &&
			expiresInDays >= 1 &&
			expiresInDays <= BAN_DAYS_MAX
		)
	) {
		return {
			ok: false,
			error: `Enter whole days from 1 to ${BAN_DAYS_MAX}, or leave it empty for a ban without an end.`,
		};
	}
	return await runAction("Failed to ban user", () =>
		sendJson(`/api/admin/users/${userId}/ban`, "POST", {
			reason,
			expiresInDays,
		})
	);
}

export async function unbanUserAction(userId: string): Promise<ActionResult> {
	return await runAction("Failed to unban user", () =>
		serverFetch(`/api/admin/users/${userId}/unban`, { method: "POST" })
	);
}

export async function revokeAllSessionsAction(
	userId: string
): Promise<ActionResult> {
	return await runAction("Failed to revoke sessions", () =>
		serverFetch(`/api/admin/users/${userId}/revoke-sessions`, {
			method: "POST",
		})
	);
}

/** Takes every two-step method off an account; the API keeps the reason. */
export async function resetTwoStepAction(
	userId: string,
	reason: string
): Promise<ActionResult> {
	return await runAction("Failed to reset two-step sign-in", () =>
		sendJson(
			`/api/admin/two-step/${encodeURIComponent(userId)}/reset`,
			"POST",
			{ reason }
		)
	);
}

export async function removeUserAction(userId: string): Promise<ActionResult> {
	return await runAction("Failed to delete user", () =>
		serverFetch(`/api/admin/users/${userId}`, { method: "DELETE" })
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
): Promise<ActionResult> {
	// The API finds the session by its token; it does not read the user id.
	return await runAction("Failed to revoke session", () =>
		serverFetch(`/api/admin/users/_/sessions/${sessionToken}`, {
			method: "DELETE",
		})
	);
}

export async function bulkDeleteUsersAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk delete failed", () =>
		sendJson("/api/admin/users/bulk-delete", "POST", { ids })
	);
}

export async function bulkUnbanUsersAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk unban failed", () =>
		sendJson("/api/admin/users/bulk-unban", "POST", { ids })
	);
}
