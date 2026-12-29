import {
	ALERT_TYPES,
	type AlertType,
	type AlertTypeChoice,
	type EmailAlertChoice,
	isAlertType,
	isEmailAlertType,
} from "@updatenight/types/alerts";

/**
 * A channel's choice is stored as the list of kinds it gets. No list means
 * the channel was never changed, and then every kind is on.
 */
export type StoredTypes = readonly string[] | null | undefined;

export function wantsType(stored: StoredTypes, type: AlertType): boolean {
	return stored == null || stored.includes(type);
}

export function typeChoice(stored: StoredTypes): AlertTypeChoice {
	const choice = {} as AlertTypeChoice;
	for (const type of ALERT_TYPES) {
		choice[type] = wantsType(stored, type);
	}
	return choice;
}

/**
 * Reads the body of PUT .../types: { types: { reply: false, ... } }. Unknown
 * kinds or values that are not booleans make the whole body invalid.
 */
export function readTypePatch(body: unknown): Partial<AlertTypeChoice> | null {
	if (!body || typeof body !== "object") {
		return null;
	}
	const types = (body as { types?: unknown }).types;
	if (!types || typeof types !== "object" || Array.isArray(types)) {
		return null;
	}
	const patch: Partial<AlertTypeChoice> = {};
	const entries = Object.entries(types);
	if (entries.length === 0) {
		return null;
	}
	for (const [key, value] of entries) {
		if (!(isAlertType(key) && typeof value === "boolean")) {
			return null;
		}
		patch[key] = value;
	}
	return patch;
}

/** The stored list after a change, in the settings order. */
export function applyTypePatch(
	stored: StoredTypes,
	patch: Partial<AlertTypeChoice>
): AlertType[] {
	const choice = { ...typeChoice(stored), ...patch };
	return ALERT_TYPES.filter((type) => choice[type]);
}

/**
 * The mails a member gets, from the stored list of kinds that are off. Job
 * mails are in it only while the server sends them.
 */
export function emailChoice(
	off: readonly string[],
	withJobs = false
): EmailAlertChoice {
	return {
		follow: !off.includes("follow"),
		reply: !off.includes("reply"),
		...(withJobs ? { job: !off.includes("job") } : {}),
	};
}

/** Reads the body of PUT /email/types: like readTypePatch, but only mailed kinds. */
export function readEmailTypePatch(
	body: unknown
): Partial<EmailAlertChoice> | null {
	const patch = readTypePatch(body);
	if (!(patch && Object.keys(patch).every(isEmailAlertType))) {
		return null;
	}
	return patch;
}
