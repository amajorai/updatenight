import {
	APIError,
	createAuthMiddleware,
	getSessionFromCtx,
	isAPIError,
} from "better-auth/api";
import { auditTwoStep, hashCode, saveSessionProof } from "./confirm.ts";
import { RECOVERY_CODES_ACTION } from "./gate.ts";
import type { TwoStepStore } from "./store.ts";

const APP_CODE = "/two-factor/verify-totp";
const PASSKEY_ADDED = "/passkey/verify-registration";
const DEVICE_SESSION = "/device/token";

// The routes of the two-factor and passkey plugins that prove a second step
// or change the methods of an account, and the audit line of each.
const AUDIT_ACTIONS: ReadonlyMap<string, string | null> = new Map<
	string,
	string | null
>([
	[APP_CODE, "two_step.app_verified"],
	["/two-factor/verify-backup-code", "two_step.recovery_code_used"],
	["/two-factor/disable", "two_step.app_removed"],
	["/passkey/verify-authentication", null],
	[PASSKEY_ADDED, "two_step.passkey_added"],
	["/passkey/delete-passkey", "two_step.passkey_removed"],
]);

// A right answer to one of these gives the person a new session, which
// carries the proof.
const SIGN_IN_PATHS: ReadonlySet<string> = new Set([
	APP_CODE,
	"/two-factor/verify-backup-code",
	"/passkey/verify-authentication",
]);

/**
 * `hooks.before` of the auth server: adding a passkey stays on the session
 * that asked for it.
 */
export const twoStepBeforeHook = createAuthMiddleware((ctx) => {
	const body = ctx.body as { createSession?: unknown } | undefined;
	if (ctx.path === PASSKEY_ADDED && body?.createSession) {
		throw new APIError("BAD_REQUEST", {
			message: "Adding a passkey does not sign in",
		});
	}
	return Promise.resolve();
});

/**
 * `databaseHooks.session.create.before` of the auth server: marks a session
 * made for a device code. Its age says nothing about the last sign-in.
 */
export function markDeviceSession(
	_session: unknown,
	context: { path?: string } | null
): Promise<{ data: { viaDevice?: boolean } }> {
	const viaDevice = context?.path === DEVICE_SESSION;
	return Promise.resolve({ data: viaDevice ? { viaDevice } : {} });
}

interface SessionOwner {
	session: { id: string; userId: string };
	user: { id: string; twoFactorEnabled?: unknown };
}

/** Remembers a second step that was just proved, or a first method. */
async function saveProofOf(
	store: TwoStepStore,
	path: string,
	{ session, user }: SessionOwner
): Promise<void> {
	if (SIGN_IN_PATHS.has(path)) {
		await saveSessionProof(store, session);
		return;
	}
	if (path !== PASSKEY_ADDED || user.twoFactorEnabled === true) {
		return;
	}
	if ((await store.countPasskeys(user.id)) <= 1) {
		// The page makes the recovery codes right after the first passkey.
		await saveSessionProof(store, session, RECOVERY_CODES_ACTION);
	}
}

/** Settles the code of a sign-in or of the set-up of an app: it is used up. */
async function settleAppCode(
	store: TwoStepStore,
	ctx: { body?: unknown; path?: string; request?: Request },
	userId: string
): Promise<void> {
	// A call of the confirm dialog has no request; it settles its own code.
	if (ctx.path !== APP_CODE || !ctx.request) {
		return;
	}
	const { code } = (ctx.body ?? {}) as { code?: unknown };
	if (typeof code === "string") {
		await store.spendCode(userId, hashCode(userId, code));
	}
}

async function auditPath(
	store: TwoStepStore,
	path: string,
	userId: string
): Promise<void> {
	const action = AUDIT_ACTIONS.get(path);
	if (action) {
		await auditTwoStep(store, { action, actorId: userId, targetId: userId });
	}
}

/**
 * `hooks.after` of the auth server: a session made with an authenticator
 * code, a recovery code or a passkey, and one that has just added a passkey
 * as the first method, counts as confirmed. A code checked for a session that
 * stays the same is remembered by the API instead (POST /api/two-step/confirm).
 */
export function twoStepAfterHook(store: () => TwoStepStore) {
	return createAuthMiddleware(async (ctx) => {
		const { path } = ctx;
		if (!(path && AUDIT_ACTIONS.has(path))) {
			return;
		}
		if (isAPIError(ctx.context.returned)) {
			return;
		}
		const signedIn = ctx.context.newSession;
		if (SIGN_IN_PATHS.has(path) && !signedIn) {
			return;
		}
		const current =
			signedIn ?? (await getSessionFromCtx(ctx).catch(() => null));
		if (!current) {
			return;
		}
		const { userId } = current.session;
		await saveProofOf(store(), path, current);
		await settleAppCode(store(), ctx, userId);
		await auditPath(store(), path, userId);
	});
}
