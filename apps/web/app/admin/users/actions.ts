"use server";

import { getSession } from "@updatenight/auth";
import { headers } from "next/headers";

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

async function requireAdminSession() {
	const requestHeaders = await headers();
	const session = await getSession(
		new Request("http://localhost", { headers: requestHeaders })
	);
	if (!session?.user) {
		throw new Error("Unauthorized");
	}
	return { session, requestHeaders };
}

export async function fetchUsersAction(search?: string): Promise<UserRow[]> {
	const { requestHeaders } = await requireAdminSession();
	const { auth } = await import("@updatenight/auth");
	const result = await auth.api.listUsers({
		query: {
			searchValue: search || undefined,
			searchField: search ? "email" : undefined,
			searchOperator: search ? "contains" : undefined,
			limit: 200,
			offset: 0,
			sortBy: "createdAt",
			sortDirection: "desc",
		},
		headers: requestHeaders,
	});
	// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped list result
	const users = (result as any)?.users ?? [];
	return users.map(
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped user
		(u: any): UserRow => ({
			id: u.id,
			email: u.email,
			name: u.name ?? "",
			username: u.username ?? undefined,
			image: u.image ?? null,
			role: u.role ?? "user",
			banned: u.banned ?? false,
			banReason: u.banReason ?? null,
			banExpires: u.banExpires ? new Date(u.banExpires).toISOString() : null,
			createdAt: new Date(u.createdAt).toISOString(),
		})
	) as UserRow[];
}

export async function setRoleAction(
	userId: string,
	role: string
): Promise<{ ok: boolean }> {
	const { session, requestHeaders } = await requireAdminSession();
	const { auth } = await import("@updatenight/auth");
	const { connectMongo, AuditLog } = await import("@updatenight/db");
	// biome-ignore lint/suspicious/noExplicitAny: role is validated upstream
	await (auth.api as any).setRole({
		body: { userId, role },
		headers: requestHeaders,
	});
	await connectMongo();
	await AuditLog.create({
		actorId: session.user.id,
		action: "user.setRole",
		targetId: userId,
		meta: { role },
	});
	return { ok: true };
}

export async function banUserAction(
	userId: string,
	reason?: string,
	expiresInDays?: number
): Promise<{ ok: boolean }> {
	const { session, requestHeaders } = await requireAdminSession();
	const { auth } = await import("@updatenight/auth");
	const { connectMongo, AuditLog } = await import("@updatenight/db");
	await auth.api.banUser({
		body: {
			userId,
			banReason: reason || undefined,
			banExpiresIn: expiresInDays ? expiresInDays * 60 * 60 * 24 : undefined,
		},
		headers: requestHeaders,
	});
	await connectMongo();
	await AuditLog.create({
		actorId: session.user.id,
		action: "user.ban",
		targetId: userId,
		meta: { reason, expiresInDays },
	});
	return { ok: true };
}

export async function unbanUserAction(
	userId: string
): Promise<{ ok: boolean }> {
	const { session, requestHeaders } = await requireAdminSession();
	const { auth } = await import("@updatenight/auth");
	const { connectMongo, AuditLog } = await import("@updatenight/db");
	await auth.api.unbanUser({ body: { userId }, headers: requestHeaders });
	await connectMongo();
	await AuditLog.create({
		actorId: session.user.id,
		action: "user.unban",
		targetId: userId,
	});
	return { ok: true };
}

export async function revokeAllSessionsAction(
	userId: string
): Promise<{ ok: boolean }> {
	const { session, requestHeaders } = await requireAdminSession();
	const { auth } = await import("@updatenight/auth");
	const { connectMongo, AuditLog } = await import("@updatenight/db");
	await auth.api.revokeUserSessions({
		body: { userId },
		headers: requestHeaders,
	});
	await connectMongo();
	await AuditLog.create({
		actorId: session.user.id,
		action: "user.revokeAllSessions",
		targetId: userId,
	});
	return { ok: true };
}

export async function removeUserAction(
	userId: string
): Promise<{ ok: boolean }> {
	const { session, requestHeaders } = await requireAdminSession();
	const { auth } = await import("@updatenight/auth");
	const { connectMongo, AuditLog } = await import("@updatenight/db");
	await auth.api.removeUser({ body: { userId }, headers: requestHeaders });
	await connectMongo();
	await AuditLog.create({
		actorId: session.user.id,
		action: "user.delete",
		targetId: userId,
	});
	return { ok: true };
}

export async function createUserAction(
	email: string,
	password: string,
	name: string,
	role: string
): Promise<{ ok: boolean }> {
	const { session, requestHeaders } = await requireAdminSession();
	const { auth } = await import("@updatenight/auth");
	const { connectMongo, AuditLog } = await import("@updatenight/db");
	// biome-ignore lint/suspicious/noExplicitAny: role string not narrowed to union
	const result = await (auth.api as any).createUser({
		body: { email, password, name, role },
		headers: requestHeaders,
	});
	await connectMongo();
	// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped result
	const userId = (result as any)?.user?.id ?? "unknown";
	await AuditLog.create({
		actorId: session.user.id,
		action: "user.create",
		targetId: userId,
		meta: { email, role },
	});
	return { ok: true };
}

export async function listSessionsAction(
	userId: string
): Promise<SessionRow[]> {
	const { requestHeaders } = await requireAdminSession();
	const { auth } = await import("@updatenight/auth");
	const result = await auth.api.listUserSessions({
		body: { userId },
		headers: requestHeaders,
	});
	// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped result
	const sessions = (result as any)?.sessions ?? [];
	return sessions.map(
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped session
		(s: any): SessionRow => ({
			id: s.id,
			token: s.token,
			ipAddress: s.ipAddress ?? null,
			userAgent: s.userAgent ?? null,
			expiresAt: new Date(s.expiresAt).toISOString(),
			createdAt: new Date(s.createdAt).toISOString(),
		})
	) as SessionRow[];
}

export async function revokeSessionAction(
	sessionToken: string
): Promise<{ ok: boolean }> {
	const { requestHeaders } = await requireAdminSession();
	const { auth } = await import("@updatenight/auth");
	await auth.api.revokeUserSession({
		body: { sessionToken },
		headers: requestHeaders,
	});
	return { ok: true };
}

export async function bulkDeleteUsersAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { requestHeaders } = await requireAdminSession();
		const { auth } = await import("@updatenight/auth");
		await Promise.all(
			ids.map((id) =>
				auth.api.removeUser({ body: { userId: id }, headers: requestHeaders })
			)
		);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk delete failed",
		};
	}
}

export async function bulkUnbanUsersAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { requestHeaders } = await requireAdminSession();
		const { auth } = await import("@updatenight/auth");
		await Promise.all(
			ids.map((id) =>
				auth.api.unbanUser({ body: { userId: id }, headers: requestHeaders })
			)
		);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk unban failed",
		};
	}
}
