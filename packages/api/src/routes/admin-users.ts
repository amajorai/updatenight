// The accounts: list, add, role, ban and sessions.
// Mounted in admin.ts, behind its guard: admins only.

import { zValidator } from "@hono/zod-validator";
import { auth } from "@updatenight/auth";
import { Hono } from "hono";
import { z } from "zod";
import { authRefusal } from "../lib/auth-refusal.ts";
import type { AppEnv } from "../types.ts";
import { literal } from "./admin-deals-shared.ts";

// The roles this code knows. The auth server stores whatever it is given, and
// an account with any other role is shut out of everything a role opens.
const assignableRole = z.enum(["user", "editor", "admin"]);

// Ten years. For longer, leave the days out: that ban has no end.
const BAN_DAYS_MAX = 3650;

const admin = new Hono<AppEnv>();

// The auth library throws when it refuses something. The page shows its words.
admin.onError((error, c) => {
	const refusal = authRefusal(error);
	if (refusal) {
		return c.json({ error: refusal.error }, refusal.status);
	}
	throw error;
});

admin.get("/users", async (c) => {
	// Users are managed by Better-Auth in the users collection
	// This is a read-only endpoint
	const { User } = await import("@updatenight/db");
	const q = c.req.query("q")?.trim();
	const words = { $regex: literal(q ?? ""), $options: "i" };
	const filter = q
		? { $or: [{ name: words }, { username: words }, { email: words }] }
		: {};
	const users = (await User.find(filter)
		.select("-password")
		.sort({ createdAt: -1 })
		.limit(100)
		.lean()) as unknown as { _id: unknown }[];
	// The page names an account by `id` in every action.
	return c.json(users.map((user) => ({ ...user, id: String(user._id) })));
});

admin.post(
	"/users/bulk-unban",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { AuditLog } = await import("@updatenight/db");
		const actor = c.get("user") as { id: string };
		const { ids } = c.req.valid("json");
		const headers = c.req.raw.headers;
		await Promise.all(
			ids.map(async (userId) => {
				await auth.api.unbanUser({ body: { userId }, headers });
				await AuditLog.create({
					actorId: actor.id,
					action: "user.unban",
					targetId: userId,
				});
			})
		);
		return c.json({ ok: true });
	}
);

admin.post(
	"/users",
	zValidator(
		"json",
		z.object({
			email: z.string().email(),
			password: z.string().min(8),
			name: z.string().min(1),
			role: assignableRole.default("user"),
		})
	),
	async (c) => {
		const body = c.req.valid("json");
		const headers = c.req.raw.headers;
		// biome-ignore lint/suspicious/noExplicitAny: role string not narrowed to union
		const result = await (auth.api as any).createUser({ body, headers });
		return c.json(result, 201);
	}
);

admin.patch(
	"/users/:id/role",
	zValidator("json", z.object({ role: assignableRole })),
	async (c) => {
		const { AuditLog } = await import("@updatenight/db");
		const actor = c.get("user") as { id: string };
		const userId = c.req.param("id");
		const { role } = c.req.valid("json");
		// The only admin could shut the site's admin area for good this way.
		if (userId === actor.id) {
			return c.json({ error: "You cannot change your own role" }, 400);
		}
		const headers = c.req.raw.headers;
		// biome-ignore lint/suspicious/noExplicitAny: better-auth admin plugin type
		const result = await (auth.api as any).setRole({
			body: { userId, role },
			headers,
		});
		await AuditLog.create({
			actorId: actor.id,
			action: "user.setRole",
			targetId: userId,
			// biome-ignore lint/suspicious/noExplicitAny: meta is untyped mixed
			meta: { role } as any,
		});
		return c.json(result);
	}
);

admin.post(
	"/users/:id/ban",
	zValidator(
		"json",
		z.object({
			reason: z.string().optional(),
			// Left out for a ban without an end.
			expiresInDays: z.number().int().min(1).max(BAN_DAYS_MAX).optional(),
		})
	),
	async (c) => {
		const { AuditLog } = await import("@updatenight/db");
		const actor = c.get("user") as { id: string };
		const userId = c.req.param("id");
		const body = c.req.valid("json");
		const headers = c.req.raw.headers;
		await auth.api.banUser({
			body: {
				userId,
				banReason: body.reason,
				banExpiresIn: body.expiresInDays
					? body.expiresInDays * 86_400
					: undefined,
			},
			headers,
		});
		await AuditLog.create({
			actorId: actor.id,
			action: "user.ban",
			targetId: userId,
		});
		return c.json({ ok: true });
	}
);

admin.post("/users/:id/unban", async (c) => {
	const { AuditLog } = await import("@updatenight/db");
	const actor = c.get("user") as { id: string };
	const userId = c.req.param("id");
	const headers = c.req.raw.headers;
	await auth.api.unbanUser({ body: { userId }, headers });
	await AuditLog.create({
		actorId: actor.id,
		action: "user.unban",
		targetId: userId,
	});
	return c.json({ ok: true });
});

admin.post("/users/:id/revoke-sessions", async (c) => {
	const { AuditLog } = await import("@updatenight/db");
	const actor = c.get("user") as { id: string };
	const userId = c.req.param("id");
	const headers = c.req.raw.headers;
	await auth.api.revokeUserSessions({ body: { userId }, headers });
	await AuditLog.create({
		actorId: actor.id,
		action: "user.revokeSessions",
		targetId: userId,
	});
	return c.json({ ok: true });
});

admin.get("/users/:id/sessions", async (c) => {
	const userId = c.req.param("id");
	const headers = c.req.raw.headers;
	const result = await auth.api.listUserSessions({ body: { userId }, headers });
	// biome-ignore lint/suspicious/noExplicitAny: better-auth result type
	return c.json((result as any)?.sessions ?? []);
});

admin.delete("/users/:id/sessions/:sessionId", async (c) => {
	const sessionId = c.req.param("sessionId");
	const headers = c.req.raw.headers;
	await auth.api.revokeUserSession({
		body: { sessionToken: sessionId },
		headers,
	});
	return c.json({ ok: true });
});

export { admin as adminUsers };
