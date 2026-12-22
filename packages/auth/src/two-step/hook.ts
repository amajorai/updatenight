import {
	createAuthMiddleware,
	getSessionFromCtx,
	isAPIError,
} from "better-auth/api";
import { auditTwoStep, saveSessionProof } from "./confirm.ts";
import type { TwoStepStore } from "./store.ts";

// The routes of the two-factor and passkey plugins that prove a second step
// or change the methods of an account, and the audit line of each.
const AUDIT_ACTIONS: ReadonlyMap<string, string | null> = new Map<
	string,
	string | null
>([
	["/two-factor/verify-totp", "two_step.app_verified"],
	["/two-factor/verify-backup-code", "two_step.recovery_code_used"],
	["/two-factor/disable", "two_step.app_removed"],
	["/passkey/verify-authentication", null],
	["/passkey/verify-registration", "two_step.passkey_added"],
	["/passkey/delete-passkey", "two_step.passkey_removed"],
]);

// A right answer to one of these gives the person a new session, which
// carries the proof.
const SIGN_IN_PATHS: ReadonlySet<string> = new Set([
	"/two-factor/verify-totp",
	"/two-factor/verify-backup-code",
	"/passkey/verify-authentication",
]);

/**
 * `hooks.after` of the auth server: a session made with an authenticator
 * code, a recovery code or a passkey, and one that has just added a passkey,
 * counts as confirmed. A code checked for a session that stays the same is
 * remembered by the API instead (POST /api/two-step/confirm).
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
		const signedIn = ctx.context.newSession?.session;
		if (SIGN_IN_PATHS.has(path) && !signedIn) {
			return;
		}
		const session =
			signedIn ?? (await getSessionFromCtx(ctx).catch(() => null))?.session;
		if (!session) {
			return;
		}
		if (SIGN_IN_PATHS.has(path) || path === "/passkey/verify-registration") {
			await saveSessionProof(store(), session);
		}
		const action = AUDIT_ACTIONS.get(path);
		if (action) {
			await auditTwoStep(store(), {
				action,
				actorId: session.userId,
				targetId: session.userId,
			});
		}
	});
}
