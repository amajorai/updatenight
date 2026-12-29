/**
 * Settings of the reference import, read from the environment. A wrong value
 * throws AutoConfigError with the name of the setting: a run never starts on
 * a guess.
 *
 * - REFERENCE_IMPORT_ENABLED=true         runs may spend AI and write entries
 * - REFERENCE_IMPORT_LIMIT=20             most links a run takes (1 to 200)
 * - REFERENCE_IMPORT_INTERVAL_HOURS=4     hours between two runs (1 to 168)
 */
import { AutoConfigError } from "../auto/config.ts";

export interface ReferenceSettings {
	enabled: boolean;
	intervalHours: number;
	/** Most links a run takes through the AI stages. */
	limit: number;
}

export const MAX_REFERENCE_LIMIT = 200;
const DEFAULT_LIMIT = 20;
const DEFAULT_INTERVAL_HOURS = 4;
const MAX_INTERVAL_HOURS = 168;

type Env = Record<string, string | undefined>;

function wholeNumber(
	source: Env,
	name: string,
	fallback: number,
	max: number
): number {
	const raw = source[name]?.trim();
	if (!raw) {
		return fallback;
	}
	const value = Number(raw);
	if (!(Number.isInteger(value) && value >= 1 && value <= max)) {
		throw new AutoConfigError(
			`${name} must be a whole number from 1 to ${max}`
		);
	}
	return value;
}

export function loadReferenceSettings(
	source: Env = process.env
): ReferenceSettings {
	const enabled = source.REFERENCE_IMPORT_ENABLED?.trim() ?? "";
	if (enabled && enabled !== "true" && enabled !== "false") {
		throw new AutoConfigError("REFERENCE_IMPORT_ENABLED must be true or false");
	}
	return {
		enabled: enabled === "true",
		intervalHours: wholeNumber(
			source,
			"REFERENCE_IMPORT_INTERVAL_HOURS",
			DEFAULT_INTERVAL_HOURS,
			MAX_INTERVAL_HOURS
		),
		limit: wholeNumber(
			source,
			"REFERENCE_IMPORT_LIMIT",
			DEFAULT_LIMIT,
			MAX_REFERENCE_LIMIT
		),
	};
}
