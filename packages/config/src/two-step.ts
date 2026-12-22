// The two-step rules of the site, shared by the auth server, the API and the
// web app: which answers ask for a second step, and how long one lasts.

/** No method is set up yet: the account must add one first. */
export const TWO_STEP_SETUP = "TWO_STEP_SETUP";
/** A method is set up: the person must confirm it is them. */
export const TWO_STEP_CONFIRM = "TWO_STEP_CONFIRM";
/** The first method may only be added soon after a sign-in. */
export const TWO_STEP_SIGN_IN_AGAIN = "TWO_STEP_SIGN_IN_AGAIN";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

/** How long critical actions stay quiet after one confirmation. */
export const CONFIRM_QUIET_MS = 30 * MINUTE;
/** How long one confirmation opens the admin area on a session. */
export const SESSION_PROOF_MS = 7 * DAY;
/** How long the pass for one role change or reset is good for. */
export const ONE_TIME_PASS_MS = 5 * MINUTE;
/** How soon after a sign-in the first method may be added. */
export const FRESH_SIGN_IN_MS = 30 * MINUTE;
/** Wrong codes in a row before checks pause, and for how long. */
export const MAX_WRONG_CODES = 5;
export const WRONG_CODE_PAUSE_MS = 15 * MINUTE;
/** The notice existing admins get before the rule starts. */
export const DEFAULT_NOTICE_DAYS = 3;

/** An authenticator app, a passkey, or a one-time recovery code. */
export type TwoStepMethod = "app" | "passkey" | "recovery";

/**
 * Where an account stands: nothing asked, set-up announced but not needed
 * yet, set-up needed now, or a confirmation needed on this session.
 */
export type TwoStepState = "ok" | "notice" | "setup" | "confirm";

/** What GET /api/two-step answers for the signed-in account. */
export interface TwoStepStatus {
	/** An authenticator app is set up. */
	app: boolean;
	/** When this session was last confirmed. */
	confirmedAt: string | null;
	/** When admin pages close for accounts without a method. */
	enforceAt: string | null;
	/** Whether a method can be added now, without signing in again first. */
	freshSignIn: boolean;
	/** The ways this account can confirm. */
	methods: TwoStepMethod[];
	/** The account has a password, which some changes ask for. */
	needsPassword: boolean;
	passkeys: number;
	recoveryCodesLeft: number;
	/** The account has an admin or staff role, so a method is required. */
	staff: boolean;
	state: TwoStepState;
}

/** The body of a refusal, always with status 403. */
export interface TwoStepRefusal {
	/** The action the confirmation is for, when it is good for one only. */
	action?: string;
	code:
		| typeof TWO_STEP_CONFIRM
		| typeof TWO_STEP_SETUP
		| typeof TWO_STEP_SIGN_IN_AGAIN;
	error: string;
	methods?: TwoStepMethod[];
}

const STAFF_ROLES: ReadonlySet<string> = new Set(["editor", "admin"]);

/** True for a stored role (or a comma list of them) of the staff. */
export function isStaffRole(role: unknown): boolean {
	return (
		typeof role === "string" &&
		role.split(",").some((part) => STAFF_ROLES.has(part.trim()))
	);
}
