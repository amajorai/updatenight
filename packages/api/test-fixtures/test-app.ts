import type { Context, Env, Next, Schema } from "hono";
import { Hono } from "hono";
import type { AppEnv } from "../src/types.ts";

// The route test scaffolding every api test used to write by hand: a Hono app
// that signs in a viewer, the stubbed guards module and JSON request bodies.

export type Viewer = AppEnv["Variables"]["user"];

// A Hono app that sets the viewer read from `viewer` on every request and
// mounts `route` (any route app of this package) under `path`. The viewer is
// read per request, so a test can change it between calls. `session` is the
// answer of getSession, for routes that look at the session itself.
export function appWithViewer<
	E extends Env,
	S extends Schema,
	BasePath extends string,
>(
	path: string,
	route: Hono<E, S, BasePath>,
	viewer: () => Viewer,
	session: () => unknown = () => null
): Hono<AppEnv> {
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("session", session());
		c.set("user", viewer());
		// Two-step sign-in has its own tests (middleware/guards.two-step.test.ts).
		c.set("twoStepCheck", async () => null);
		await next();
	});
	app.route(path, route);
	return app;
}

// The middleware of requireUserMiddleware: 401 without a viewer, otherwise
// the viewer is set on the context.
export function requireViewer(viewer: () => Viewer) {
	return async (context: Context<AppEnv>, next: Next) => {
		const user = viewer();
		if (!user) {
			return context.json({ error: "Unauthorized" }, 401);
		}
		context.set("user", user);
		await next();
	};
}

// A stand-in for middleware/guards.ts whose requireUserMiddleware signs in
// the viewer read from `viewer`. Register it from the test file, since
// mock.module resolves the path from its caller:
// mock.module("../middleware/guards.ts", () => signedInGuards(() => viewer)).
export function signedInGuards(viewer: () => Viewer) {
	return { requireUserMiddleware: () => requireViewer(viewer) };
}

// signedInGuards plus a requireRoleMiddleware: 401 without a viewer, 403 when
// the route asks for "admin" and `role` is not "admin". The role is the
// viewer's own unless the test keeps it apart.
export function roleGuards(
	viewer: () => Viewer,
	role: () => string | undefined = () => viewer()?.role
) {
	return {
		...signedInGuards(viewer),
		requireRoleMiddleware:
			(required: string) => async (context: Context<AppEnv>, next: Next) => {
				if (!viewer()) {
					return context.json({ error: "Unauthorized" }, 401);
				}
				if (required === "admin" && role() !== "admin") {
					return context.json({ error: "Forbidden" }, 403);
				}
				await next();
			},
	};
}

// Request options with a JSON body, or none when `body` is undefined.
export function jsonInit(
	method: string,
	body?: unknown,
	headers: Record<string, string> = {}
): RequestInit {
	if (body === undefined) {
		return { method };
	}
	return {
		method,
		headers: { "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body),
	};
}
