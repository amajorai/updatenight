import { auth } from "@updatenight/auth";
import {
	hashRecoveryCode,
	makeRecoveryCodes,
} from "@updatenight/auth/two-step/confirm";
import type { TwoStepStore } from "@updatenight/auth/two-step/store";

// The checks of the confirm dialog, done by the two-factor and passkey
// plugins. `headers` are those of the request, with its session cookie.

const SERVER_ERROR = 500;

/** An answer below 500 of the auth server, not a failure of its own. */
function isRefusal(error: unknown): boolean {
	const status = (error as { statusCode?: unknown } | null)?.statusCode;
	return typeof status === "number" && status < SERVER_ERROR;
}

/** False when the auth server refuses; its own failures are thrown. */
async function accepted(check: () => Promise<unknown>): Promise<boolean> {
	try {
		await check();
		return true;
	} catch (error) {
		if (isRefusal(error)) {
			return false;
		}
		throw error;
	}
}

export function checkAppCode(headers: Headers, code: string): Promise<boolean> {
	return accepted(() => auth.api.verifyTOTP({ body: { code }, headers }));
}

/** Spends the recovery code when it is right. */
export function checkRecoveryCode(
	store: TwoStepStore,
	{
		app,
		code,
		headers,
		userId,
	}: { app: boolean; code: string; headers: Headers; userId: string }
): Promise<boolean> {
	return app
		? accepted(() =>
				auth.api.verifyBackupCode({
					body: { code, disableSession: true },
					headers,
				})
			)
		: store.spendRecoveryCode(userId, hashRecoveryCode(userId, code));
}

/**
 * Checks a passkey answer for the signed-in account. The plugin signs the
 * owner of the passkey in; that extra session is removed at once, and only
 * a passkey of the same account counts.
 */
export async function checkPasskey(
	headers: Headers,
	userId: string,
	response: unknown
): Promise<boolean> {
	let owner: string | undefined;
	const right = await accepted(async () => {
		const { session } = await auth.api.verifyPasskeyAuthentication({
			body: { response } as never,
			headers,
		});
		owner = session.userId;
		const { internalAdapter } = await auth.$context;
		await internalAdapter.deleteSession(session.token);
	});
	return right && owner === userId;
}

export async function recoveryCodesLeft(
	store: TwoStepStore,
	userId: string,
	app: boolean
): Promise<number> {
	if (!app) {
		return store.countRecoveryCodes(userId);
	}
	let left = 0;
	await accepted(async () => {
		const { backupCodes } = await auth.api.viewBackupCodes({
			body: { userId },
		});
		left = backupCodes.length;
	});
	return left;
}

/**
 * New recovery codes in place of the old ones, or null when the password was
 * wrong. The two-factor plugin keeps those of an authenticator app, which
 * also work at sign-in.
 */
export async function newRecoveryCodes(
	store: TwoStepStore,
	{
		app,
		headers,
		password,
		userId,
	}: { app: boolean; headers: Headers; password?: string; userId: string }
): Promise<string[] | null> {
	if (!app) {
		return makeRecoveryCodes(store, userId);
	}
	let codes: string[] | null = null;
	await accepted(async () => {
		const made = await auth.api.generateBackupCodes({
			body: { password },
			headers,
		});
		codes = made.backupCodes;
	});
	return codes;
}

export async function hasPassword(userId: string): Promise<boolean> {
	const { internalAdapter } = await auth.$context;
	const accounts = await internalAdapter.findAccounts(userId);
	return accounts.some((account) => account.providerId === "credential");
}
