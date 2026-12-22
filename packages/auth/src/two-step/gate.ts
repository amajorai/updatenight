import {
	CONFIRM_QUIET_MS,
	FRESH_SIGN_IN_MS,
	isStaffRole,
	TWO_STEP_CONFIRM,
	TWO_STEP_SETUP,
	TWO_STEP_SIGN_IN_AGAIN,
	type TwoStepMethod,
	type TwoStepRefusal,
	type TwoStepState,
	type TwoStepStatus,
} from "@updatenight/config/two-step";
import type { PolicyRecord, ProofRecord, TwoStepStore } from "./store.ts";

/** The signed-in account and the session of its request. */
export interface TwoStepViewer {
	id: string;
	role?: unknown;
	session: { createdAt?: Date | string | null; id: string };
	/** The authenticator app is set up (a field of the account). */
	twoFactorEnabled?: unknown;
}

/**
 * routine: open for 7 days after a confirmation on this session.
 * critical: asks again, then stays quiet for 30 minutes.
 * always: asks every time, and the answer is good for one use.
 */
export type ActionLevel = "always" | "critical" | "routine";

export interface TwoStepAction {
	/** "METHOD /path" */
	key: string;
	level: ActionLevel;
}

const SETUP_NEEDED: TwoStepRefusal = {
	code: TWO_STEP_SETUP,
	error: "Set up two-step sign-in to open the admin pages",
};

export interface Standing {
	app: boolean;
	passkeys: number;
	policy: PolicyRecord | null;
	proof: ProofRecord | null;
	state: TwoStepState;
}

function stateOf(
	viewer: TwoStepViewer,
	standing: Omit<Standing, "state">,
	now: Date
): TwoStepState {
	const { app, passkeys, policy, proof } = standing;
	if (!(policy && isStaffRole(viewer.role))) {
		return "ok";
	}
	if (app || passkeys > 0) {
		return proof && proof.expiresAt > now ? "ok" : "confirm";
	}
	const noticed = policy.noticeUserIds.includes(viewer.id);
	return noticed && now < policy.enforceAt ? "notice" : "setup";
}

/** Reads where an account stands. A failed read throws, never "ok". */
export async function readStanding(
	store: TwoStepStore,
	viewer: TwoStepViewer,
	now: Date
): Promise<Standing> {
	const [policy, passkeys, proof] = await Promise.all([
		store.policy(),
		store.countPasskeys(viewer.id),
		store.proof(viewer.session.id),
	]);
	const standing = {
		app: viewer.twoFactorEnabled === true,
		passkeys,
		policy,
		proof,
	};
	return { ...standing, state: stateOf(viewer, standing, now) };
}

function confirmMethods({
	app,
	passkeys,
}: Pick<Standing, "app" | "passkeys">): TwoStepMethod[] {
	const methods: TwoStepMethod[] = [];
	if (passkeys > 0) {
		methods.push("passkey");
	}
	if (app) {
		methods.push("app");
	}
	return methods.length > 0 ? [...methods, "recovery"] : [];
}

function confirmedWithin(
	proof: ProofRecord | null,
	time: number,
	now: Date
): boolean {
	return Boolean(proof && now.getTime() - proof.confirmedAt.getTime() < time);
}

function askToConfirm(standing: Standing, action?: string): TwoStepRefusal {
	return {
		...(action && { action }),
		code: TWO_STEP_CONFIRM,
		error: "Confirm it is you to go on",
		methods: confirmMethods(standing),
	};
}

/** Whether an account with a method may do this now, or what to ask. */
async function refusalWithMethod(
	store: TwoStepStore,
	viewer: TwoStepViewer,
	standing: Standing,
	action: TwoStepAction,
	now: Date
): Promise<TwoStepRefusal | null> {
	if (action.level === "always") {
		return (await store.spendPass(viewer.session.id, action.key, now))
			? null
			: askToConfirm(standing, action.key);
	}
	const open =
		action.level === "critical"
			? confirmedWithin(standing.proof, CONFIRM_QUIET_MS, now)
			: standing.state !== "confirm";
	return open ? null : askToConfirm(standing);
}

/**
 * The rule of every admin and staff route: null when the request may go on,
 * otherwise the refusal to answer. Nothing is asked before the rule has been
 * started for the site.
 */
export async function staffRefusal(
	store: TwoStepStore,
	viewer: TwoStepViewer,
	action: TwoStepAction,
	now = new Date()
): Promise<TwoStepRefusal | null> {
	const standing = await readStanding(store, viewer, now);
	if (!standing.policy) {
		return null;
	}
	if (standing.app || standing.passkeys > 0) {
		return refusalWithMethod(store, viewer, standing, action, now);
	}
	return standing.state === "setup" ? SETUP_NEEDED : null;
}

function signedInLately(viewer: TwoStepViewer, now: Date): boolean {
	const { createdAt } = viewer.session;
	return Boolean(
		createdAt &&
			now.getTime() - new Date(createdAt).getTime() < FRESH_SIGN_IN_MS
	);
}

/**
 * The rule for changes to the sign-in of the own account, for everybody: a
 * stolen session alone must not add or remove a method. An account without
 * a method has nothing to confirm with, so adding the first one needs a
 * sign-in of the last 30 minutes instead.
 */
export async function ownAccountRefusal(
	store: TwoStepStore,
	viewer: TwoStepViewer,
	action: TwoStepAction,
	now = new Date()
): Promise<TwoStepRefusal | null> {
	const standing = await readStanding(store, viewer, now);
	if (standing.app || standing.passkeys > 0) {
		return refusalWithMethod(store, viewer, standing, action, now);
	}
	if (action.level === "always" || signedInLately(viewer, now)) {
		return null;
	}
	return {
		code: TWO_STEP_SIGN_IN_AGAIN,
		error: "Sign in again to add a sign-in method",
	};
}

/** What the account page and the admin pages show. */
export async function twoStepStatus(
	store: TwoStepStore,
	viewer: TwoStepViewer,
	extra: { needsPassword: boolean; recoveryCodesLeft: number },
	now = new Date()
): Promise<TwoStepStatus> {
	const standing = await readStanding(store, viewer, now);
	const staff = isStaffRole(viewer.role);
	return {
		...extra,
		app: standing.app,
		confirmedAt: standing.proof?.confirmedAt.toISOString() ?? null,
		enforceAt: (staff && standing.policy?.enforceAt.toISOString()) || null,
		freshSignIn: signedInLately(viewer, now),
		methods: confirmMethods(standing),
		passkeys: standing.passkeys,
		staff,
		state: standing.state,
	};
}
