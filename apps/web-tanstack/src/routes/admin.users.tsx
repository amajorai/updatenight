import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "@/middleware/auth";
import { AdminUsers } from "@/components/admin/users/admin-users";
import type { SessionRow, UserRow } from "@/components/admin/users/users-types";

// Server functions stay in this route file next to their middleware; the page
// UI lives in src/components/admin/users.

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

export const fetchUsers = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.inputValidator((data: { search?: string; offset?: number; limit?: number }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const result = await auth.api.listUsers({
			query: {
				searchValue: data.search || undefined,
				searchField: data.search ? "email" : undefined,
				searchOperator: data.search ? "contains" : undefined,
				limit: data.limit ?? 200,
				offset: data.offset ?? 0,
				sortBy: "createdAt",
				sortDirection: "desc",
			},
			headers: context.headers,
		});
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped list result
		const users = (result as any)?.users ?? [];
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped user
		return users.map((u: any): UserRow => ({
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
		})) as UserRow[];
	});

export const setRole = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string; role: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		// biome-ignore lint/suspicious/noExplicitAny: role is validated upstream
		await (auth.api as any).setRole({
			body: { userId: data.userId, role: data.role },
			headers: context.headers,
		});
		await connectMongo();
		await AuditLog.create({
			actorId: context.session.user.id,
			action: "user.setRole",
			targetId: data.userId,
			meta: { role: data.role },
		});
		return { ok: true };
	});

export const banUserFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string; reason?: string; expiresInDays?: number }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		await auth.api.banUser({
			body: {
				userId: data.userId,
				banReason: data.reason || undefined,
				banExpiresIn: data.expiresInDays ? data.expiresInDays * 60 * 60 * 24 : undefined,
			},
			headers: context.headers,
		});
		await connectMongo();
		await AuditLog.create({
			actorId: context.session.user.id,
			action: "user.ban",
			targetId: data.userId,
			meta: { reason: data.reason, expiresInDays: data.expiresInDays },
		});
		return { ok: true };
	});

export const unbanUserFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		await auth.api.unbanUser({ body: { userId: data.userId }, headers: context.headers });
		await connectMongo();
		await AuditLog.create({ actorId: context.session.user.id, action: "user.unban", targetId: data.userId });
		return { ok: true };
	});

export const revokeAllSessionsFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		await auth.api.revokeUserSessions({ body: { userId: data.userId }, headers: context.headers });
		await connectMongo();
		await AuditLog.create({ actorId: context.session.user.id, action: "user.revokeAllSessions", targetId: data.userId });
		return { ok: true };
	});

export const removeUserFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		await auth.api.removeUser({ body: { userId: data.userId }, headers: context.headers });
		await connectMongo();
		await AuditLog.create({ actorId: context.session.user.id, action: "user.delete", targetId: data.userId });
		return { ok: true };
	});

export const createUserFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { email: string; password: string; name: string; role: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		// biome-ignore lint/suspicious/noExplicitAny: role string not narrowed to union
		const result = await (auth.api as any).createUser({
			body: { email: data.email, password: data.password, name: data.name, role: data.role },
			headers: context.headers,
		});
		await connectMongo();
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped result
		const userId = (result as any)?.user?.id ?? "unknown";
		await AuditLog.create({ actorId: context.session.user.id, action: "user.create", targetId: userId, meta: { email: data.email, role: data.role } });
		return { ok: true };
	});

export const listSessionsFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const result = await auth.api.listUserSessions({ body: { userId: data.userId }, headers: context.headers });
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped result
		const sessions = (result as any)?.sessions ?? [];
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped session
		return sessions.map((s: any): SessionRow => ({
			id: s.id,
			token: s.token,
			ipAddress: s.ipAddress ?? null,
			userAgent: s.userAgent ?? null,
			expiresAt: new Date(s.expiresAt).toISOString(),
			createdAt: new Date(s.createdAt).toISOString(),
		})) as SessionRow[];
	});

export const revokeSessionFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { sessionToken: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		await auth.api.revokeUserSession({ body: { sessionToken: data.sessionToken }, headers: context.headers });
		return { ok: true };
	});

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/admin/users")({
	component: AdminUsers,
});
