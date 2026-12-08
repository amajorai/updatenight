const EXTENSION_ORIGIN =
	/^(?:chrome-extension:\/\/[a-p]{32}|moz-extension:\/\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i;

export function configuredExtensionOrigins(
	value: string | undefined
): string[] {
	return (value ?? "")
		.split(",")
		.map((origin) => origin.trim())
		.filter((origin) => EXTENSION_ORIGIN.test(origin));
}

// The web address of Update Night before the move to updatenight.com. Mails
// sent before the move (verify the address, reset the password, change the
// address) carry callback links on it. It is the only origin the setting
// LEGACY_WEB_ORIGIN_UNTIL can turn on: the setting names a time, never a host.
export const LEGACY_WEB_ORIGIN = "https://app.updatenight.com";

const DAY_MS = 24 * 60 * 60 * 1000;
// The old address may be trusted for at most 7 days after the switch. When
// the setting is read it may lie up to 8 days ahead, so it can be set a day
// before the switch; a later time is taken for a mistake.
const LEGACY_WEB_ORIGIN_MAX_AHEAD_DAYS = 8;
const LEGACY_WEB_ORIGIN_MAX_AHEAD_MS =
	LEGACY_WEB_ORIGIN_MAX_AHEAD_DAYS * DAY_MS;
const MAX_HOUR = 23;
const MAX_MINUTE = 59;
const MAX_SECOND = 59;
const MINUTE_MS = 60 * 1000;
// A date and a time with a required zone: Z or +hh:mm or -hh:mm. Seconds and
// up to 3 digits of a fraction are optional.
const ISO_DATE_TIME =
	/^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})T(?<hour>\d{2}):(?<minute>\d{2})(?::(?<second>\d{2})(?:\.(?<fraction>\d{1,3}))?)?(?:Z|(?<sign>[+-])(?<zoneHour>\d{2}):(?<zoneMinute>\d{2}))$/;

// The instant an ISO 8601 date and time with a zone names, or null. Parsed by
// hand, not by Date.parse, which accepts other formats and whose handling of
// impossible dates (30 February) differs between engines.
function isoDateTimeInstant(value: string): number | null {
	const parts = ISO_DATE_TIME.exec(value)?.groups;
	if (!parts) {
		return null;
	}
	const field = (name: string): number => Number(parts[name] ?? "0");
	const year = field("year");
	const month = field("month");
	const day = field("day");
	const hour = field("hour");
	const minute = field("minute");
	const second = field("second");
	const zoneHour = field("zoneHour");
	const zoneMinute = field("zoneMinute");
	const timeInRange =
		hour <= MAX_HOUR &&
		minute <= MAX_MINUTE &&
		second <= MAX_SECOND &&
		zoneHour <= MAX_HOUR &&
		zoneMinute <= MAX_MINUTE;
	if (!timeInRange) {
		return null;
	}
	const milliseconds = Number((parts.fraction ?? "").padEnd(3, "0"));
	const local = Date.UTC(
		year,
		month - 1,
		day,
		hour,
		minute,
		second,
		milliseconds
	);
	const date = new Date(local);
	const dayExists =
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day;
	if (!dayExists) {
		return null;
	}
	const zoneSign = parts.sign === "-" ? -1 : 1;
	return local - zoneSign * (zoneHour * 60 + zoneMinute) * MINUTE_MS;
}

export interface LegacyWebOriginWindow {
	// The instant (ms since the epoch) the old address stops being trusted,
	// or null when it is never trusted.
	readonly until: number | null;
	// Why the setting was refused, without its value; null when it was not.
	readonly warning: string | null;
}

// Reads LEGACY_WEB_ORIGIN_UNTIL once. Unset: off, quietly. Not an ISO 8601
// date and time with a zone, or more than 8 days after `now`: off, with a
// warning. Anything else is kept as the end of the window, even a time that
// has passed (legacyWebOrigins then gives nothing).
export function readLegacyWebOriginUntil(
	value: string | undefined,
	now: number
): LegacyWebOriginWindow {
	const text = value?.trim() ?? "";
	if (text === "") {
		return { until: null, warning: null };
	}
	const until = isoDateTimeInstant(text);
	if (until === null) {
		return {
			until: null,
			warning: `LEGACY_WEB_ORIGIN_UNTIL is not an ISO 8601 date and time with a zone (such as 2026-12-15T16:00:00Z), so ${LEGACY_WEB_ORIGIN} is not trusted`,
		};
	}
	if (until - now > LEGACY_WEB_ORIGIN_MAX_AHEAD_MS) {
		return {
			until: null,
			warning: `LEGACY_WEB_ORIGIN_UNTIL is more than ${LEGACY_WEB_ORIGIN_MAX_AHEAD_DAYS} days ahead, so ${LEGACY_WEB_ORIGIN} is not trusted`,
		};
	}
	return { until, warning: null };
}

// The old web address while `now` is before the end of the window, else
// nothing. Nothing else can ever come out.
export function legacyWebOrigins(until: number | null, now: number): string[] {
	return until !== null && now < until ? [LEGACY_WEB_ORIGIN] : [];
}

export function safeRedirect(value: string | undefined): string {
	if (
		!value?.startsWith("/") ||
		value.startsWith("//") ||
		Array.from(value).some((character) => {
			const code = character.charCodeAt(0);
			return code === 92 || code <= 31 || code === 127;
		})
	) {
		return "/dashboard";
	}
	return value;
}

// The origin of an http or https URL, or null for anything else. Other
// schemes (blob, file, data, extension) never count as a web origin here.
function webOrigin(value: string | undefined): string | null {
	if (!value) {
		return null;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:"
			? url.origin
			: null;
	} catch {
		return null;
	}
}

export function trustedMutation(
	headers: Headers,
	requestUrl: string,
	allowedOrigins: string[]
): boolean {
	if (!headers.has("cookie")) {
		return true;
	}
	const origin = headers.get("origin");
	if (!origin || origin === "null") {
		return false;
	}
	// Extension origins have no web origin, so they are compared as the exact
	// header text. Every other value is compared by its parsed web origin.
	const candidate = EXTENSION_ORIGIN.test(origin) ? origin : webOrigin(origin);
	if (!candidate) {
		return false;
	}
	const requestOrigin = webOrigin(requestUrl);
	return (
		candidate === requestOrigin ||
		allowedOrigins.some((allowed) => allowed !== "" && allowed === candidate)
	);
}

// The index signature lets callers pass `process.env` as it is.
export interface ApiMutationOriginSettings {
	readonly BETTER_AUTH_URL?: string;
	readonly CORS_EXTENSION_ORIGINS?: string;
	readonly CORS_ORIGIN?: string;
	readonly [name: string]: string | undefined;
}

// The one allow list for cookie-authenticated mutations on the API host: the
// web app (CORS_ORIGIN), the public API origin (BETTER_AUTH_URL) and the
// configured extension origins. Behind a TLS-terminating proxy the request URL
// is reported as http, so the public https API origin has to come from
// configuration. Nothing here reads X-Forwarded-Proto, X-Forwarded-Host or
// Host, because the client controls those.
export function apiMutationOrigins(
	settings: ApiMutationOriginSettings
): string[] {
	const origins = [
		webOrigin(settings.CORS_ORIGIN),
		webOrigin(settings.BETTER_AUTH_URL),
	].filter((origin): origin is string => origin !== null);
	return [
		...new Set([
			...origins,
			...configuredExtensionOrigins(settings.CORS_EXTENSION_ORIGINS),
		]),
	];
}

// Exact origin match only: the request's own origin or one from the allow
// list above. No prefix, suffix or wildcard matching.
export function trustedApiMutation(
	headers: Headers,
	requestUrl: string,
	settings: ApiMutationOriginSettings
): boolean {
	return trustedMutation(headers, requestUrl, apiMutationOrigins(settings));
}
