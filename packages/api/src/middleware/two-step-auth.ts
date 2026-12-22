import { auth } from "@updatenight/auth";
import {
	ownAccountRefusal,
	type TwoStepAction,
	type TwoStepViewer,
} from "@updatenight/auth/two-step/gate";
import { isStaffRole, type TwoStepRefusal } from "@updatenight/config/two-step";
import { createMiddleware } from "hono/factory";
import { adminAction } from "../lib/admin-actions.ts";
import { checkStaff, twoStepStore, viewerOf } from "../lib/two-step.ts";
import type { AppEnv } from "../types.ts";

// The routes of the auth server that two-step sign-in protects. The auth
// server checks the session and the password of an account; it does not know
// the rule for admins, and a session alone may change the methods.

// Not for browsers: the authenticator secret after set-up, codes by mail (not
// offered), and new recovery codes (POST /two-step/recovery-codes makes them
// for every method).
const CLOSED: ReadonlySet<string> = new Set([
	"/two-factor/get-totp-uri",
	"/two-factor/send-otp",
	"/two-factor/verify-otp",
	"/two-factor/generate-backup-codes",
]);

// Changes to the own sign-in. "always" asks every time, "critical" is quiet
// for 30 minutes after a confirmation.
const OWN_ACCOUNT: ReadonlyMap<string, TwoStepAction["level"]> = new Map<
	string,
	TwoStepAction["level"]
>([
	["/two-factor/disable", "always"],
	["/passkey/delete-passkey", "always"],
	["/change-email", "always"],
	["/two-factor/enable", "critical"],
	["/passkey/generate-register-options", "critical"],
	["/passkey/verify-registration", "critical"],
]);

// Steps of a sign-in. With a session they would check codes without a limit
// on wrong ones; POST /two-step/confirm is the way for a signed-in account.
const SIGN_IN_STEPS: ReadonlySet<string> = new Set([
	"/two-factor/verify-totp",
	"/two-factor/verify-backup-code",
]);

const ADMIN_PREFIX = "/admin/";
// Ends an impersonation: the session is not one of an admin then.
const STOP_IMPERSONATING = "/admin/stop-impersonating";
const AUTH_PREFIX = /^(?:\/api)?\/auth(?=\/)/;
const SLASHES = /\/{2,}/g;
const LAST_SLASH = /\/$/;

/** The path below /auth, in one spelling, whatever the request wrote. */
export function authPath(pathname: string): string {
	let path = pathname;
	try {
		path = decodeURIComponent(pathname);
	} catch {
		// A path that cannot be decoded is compared as it is.
	}
	return path
		.toLowerCase()
		.replace(SLASHES, "/")
		.replace(AUTH_PREFIX, "")
		.replace(LAST_SLASH, "");
}

function isGuarded(path: string): boolean {
	return (
		(path.startsWith(ADMIN_PREFIX) && path !== STOP_IMPERSONATING) ||
		OWN_ACCOUNT.has(path) ||
		SIGN_IN_STEPS.has(path)
	);
}

/** What stops a signed-in request to a guarded route, or null. */
function refusalFor(
	viewer: TwoStepViewer,
	method: string,
	path: string
): Promise<TwoStepRefusal | { error: string } | null> {
	if (SIGN_IN_STEPS.has(path)) {
		// The first code of a new authenticator app comes this way too.
		const settingUp =
			path === "/two-factor/verify-totp" && viewer.twoFactorEnabled !== true;
		return Promise.resolve(
			settingUp ? null : { error: "Use /api/two-step/confirm" }
		);
	}
	const level = OWN_ACCOUNT.get(path);
	if (level) {
		const key = `${method} /auth${path}`;
		return ownAccountRefusal(twoStepStore, viewer, { key, level });
	}
	// The auth server refuses everybody else on its admin routes.
	return isStaffRole(viewer.role)
		? checkStaff(viewer, adminAction(method, `/auth${path}`))
		: Promise.resolve(null);
}

export function twoStepAuthGuard() {
	return createMiddleware<AppEnv>(async (c, next) => {
		const path = authPath(new URL(c.req.url).pathname);
		if (CLOSED.has(path)) {
			return c.json({ error: "Not found" }, 404);
		}
		if (isGuarded(path)) {
			// Without a session the auth server refuses these itself, and a
			// sign-in step belongs to somebody who has none yet.
			const viewer = viewerOf(
				await auth.api.getSession({ headers: c.req.raw.headers })
			);
			const refusal = viewer && (await refusalFor(viewer, c.req.method, path));
			if (refusal) {
				return c.json(refusal, 403);
			}
		}
		await next();
	});
}
