import {
	ALERT_TYPES,
	type AlertType,
	type AlertTypeChoice,
	isAlertType,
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
