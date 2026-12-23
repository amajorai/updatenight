import { createHash, randomBytes } from "node:crypto";
import {
	ONE_TIME_PASS_MS,
	SESSION_PROOF_MS,
	type TwoStepMethod,
} from "@updatenight/config/two-step";
import type { TwoStepViewer } from "./gate.ts";
import type { TwoStepStore } from "./store.ts";

const RECOVERY_CODES = 10;
const NOT_CODE_CHARACTERS = /[^a-z0-9]/g;

/** A code of one account, as it is stored: never the code itself. */
export function hashCode(userId: string, code: string): string {
	return createHash("sha256").update(`${userId}:${code}`).digest("hex");
}

export function hashRecoveryCode(userId: string, code: string): string {
	return hashCode(userId, code.toLowerCase().replace(NOT_CODE_CHARACTERS, ""));
}

/** Ten new recovery codes ("ab12c-3de4f") that replace the ones before. */
export async function makeRecoveryCodes(
	store: TwoStepStore,
	userId: string
): Promise<string[]> {
	const codes = Array.from({ length: RECOVERY_CODES }, () => {
		const code = randomBytes(5).toString("hex");
		return `${code.slice(0, 5)}-${code.slice(5)}`;
	});
	await store.saveRecoveryCodes(
		userId,
		codes.map((code) => hashRecoveryCode(userId, code))
	);
	return codes;
}

/** Remembers that this session has just proved a second step. */
export function saveSessionProof(
	store: TwoStepStore,
	session: { id: string; userId: string },
	action?: string,
	now = new Date()
): Promise<void> {
	return store.saveProof({
		confirmedAt: now,
		expiresAt: new Date(now.getTime() + SESSION_PROOF_MS),
		pass: action
			? { action, expiresAt: new Date(now.getTime() + ONE_TIME_PASS_MS) }
			: null,
		sessionId: session.id,
		userId: session.userId,
	});
}

/** Writes the audit line; a failed write must not undo what was done. */
export async function auditTwoStep(
	store: TwoStepStore,
	entry: Parameters<TwoStepStore["audit"]>[0]
): Promise<void> {
	try {
		await store.audit(entry);
	} catch {
		console.error(`[two-step] the audit line ${entry.action} was not saved`);
	}
}

export type ConfirmResult =
	| { ok: true }
	| { error: string; ok: false; pausedUntil?: Date };

export interface ConfirmInput {
	/** Set when the answer is for one always-ask action. */
	action?: string;
	/** The code typed, so that it cannot be used twice. */
	code?: string;
	method: TwoStepMethod;
	/** Checks the code or the passkey answer. */
	verify: () => Promise<boolean>;
}

const WRONG: Record<TwoStepMethod, string> = {
	app: "That code is not right. Check the app and try again",
	passkey: "That passkey did not work. Try again",
	recovery: "That recovery code is not right or was used before",
};

/** Checks one answer of the confirm dialog and remembers a right one. */
export async function confirmTwoStep(
	store: TwoStepStore,
	viewer: TwoStepViewer,
	{ action, code, method, verify }: ConfirmInput,
	now = new Date()
): Promise<ConfirmResult> {
	// Nobody can guess a passkey, so wrong codes never keep one out.
	const pausedUntil =
		method === "passkey" ? null : await store.takeTry(viewer.id, now);
	if (pausedUntil) {
		return {
			error: "Too many wrong codes. Wait 15 minutes, then try again",
			ok: false,
			pausedUntil,
		};
	}
	const meta = { method, ...(action && { for: action }) };
	const line = { actorId: viewer.id, meta, targetId: viewer.id };
	if (!(await verify())) {
		await auditTwoStep(store, { ...line, action: "two_step.check_failed" });
		return { error: WRONG[method], ok: false };
	}
	const fresh = await store.passTry(
		viewer.id,
		code ? hashCode(viewer.id, code) : null
	);
	if (!fresh && code) {
		return {
			error: "That code was just used. Wait for the next one",
			ok: false,
		};
	}
	await saveSessionProof(
		store,
		{ id: viewer.session.id, userId: viewer.id },
		action,
		now
	);
	await auditTwoStep(store, { ...line, action: "two_step.confirmed" });
	return { ok: true };
}
