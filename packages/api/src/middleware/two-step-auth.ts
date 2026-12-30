import { auth } from "@updatenight/auth";
import {
	ownAccountRefusal,
	type TwoStepViewer,
} from "@updatenight/auth/two-step/gate";
import { isStaffRole, type TwoStepRefusal } from "@updatenight/config/two-step";
import { createMiddleware } from "hono/factory";
import { adminActionOf } from "../lib/admin-actions.ts";
import { checkStaff, twoStepStore, viewerOf } from "../lib/two-step.ts";
import type { AppEnv } from "../types.ts";

// The routes of the auth server that two-step sign-in protects. The auth
// server checks the session and the password of an account; it does not know
// the rule for admins, and a session alone may change the methods.

// Not for browsers: the authenticator secret after set-up, codes by mail (not
// offered), new recovery codes (POST /two-step/recovery-codes makes them
// for every method), and the deletion of an account.
const CLOSED: ReadonlySet<string> = new Set([
	"/two-factor/get-totp-uri",
	"/two-factor/send-otp",
	"/two-factor/verify-otp",
	"/two-factor/generate-backup-codes",
	// DELETE /admin/users/:id is the way: it ends the plan of the account and
	// says why when it can not go (lib/account-removal).
	"/admin/remove-user",
]);

const APP_CODE = "/two-factor/verify-totp";
const APP_CODE_ACTION = `POST /auth${APP_CODE}`;

// Changes to the own sign-in. Each asks every time.
const OWN_ACCOUNT: ReadonlySet<string> = new Set([
	"/two-factor/disable",
	"/two-factor/enable",
	"/passkey/delete-passkey",
	"/passkey/generate-register-options",
	"/passkey/verify-registration",
	"/change-email",
]);

// Adding a method takes two requests: the first one opens the second, which
// then does not ask again.
const SECOND_REQUEST: ReadonlyMap<string, string> = new Map([
	["/two-factor/enable", APP_CODE_ACTION],
	[
		"/passkey/generate-register-options",
		"POST /auth/passkey/verify-registration",
	],
]);

// Steps of a sign-in. With a session they would check codes without a limit
// on wrong ones; POST /two-step/confirm is the way for a signed-in account.
const SIGN_IN_STEPS: ReadonlySet<string> = new Set([
	APP_CODE,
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

type Refusal = TwoStepRefusal | { error: string };

/**
 * The first code of a new authenticator app: the same rule as starting the
 * set-up, and a limit on wrong codes. A right one starts the count over
 * (hook.ts of the auth package).
 */
async function setUpCodeRefusal(
	viewer: TwoStepViewer
): Promise<Refusal | null> {
	const refusal = await ownAccountRefusal(twoStepStore, viewer, {
		key: APP_CODE_ACTION,
		level: "always",
		// A mistyped code may be typed again.
		unlocks: APP_CODE_ACTION,
	});
	if (refusal) {
		return refusal;
	}
	return (await twoStepStore.takeTry(viewer.id, new Date()))
		? { error: "Too many wrong codes. Wait 15 minutes, then try again" }
		: null;
}

/** What stops a signed-in request to a guarded route, or null. */
async function refusalFor(
	viewer: TwoStepViewer,
	request: Request,
	path: string
): Promise<Refusal | null> {
	if (SIGN_IN_STEPS.has(path)) {
		return path === APP_CODE && viewer.twoFactorEnabled !== true
			? await setUpCodeRefusal(viewer)
			: { error: "Use /api/two-step/confirm" };
	}
	if (OWN_ACCOUNT.has(path)) {
		return ownAccountRefusal(twoStepStore, viewer, {
			key: `${request.method} /auth${path}`,
			level: "always",
			unlocks: SECOND_REQUEST.get(path),
		});
	}
	// The auth server refuses everybody else on its admin routes.
	return isStaffRole(viewer.role)
		? checkStaff(viewer, await adminActionOf(request, `/auth${path}`))
		: null;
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
			const refusal = viewer && (await refusalFor(viewer, c.req.raw, path));
			if (refusal) {
				return c.json(refusal, 403);
			}
		}
		await next();
	});
}
