/**
 * The one rule for times on Update Night: they are stored in UTC and shown
 * in the viewer's own time zone. Everything here is pure and takes the zone
 * as an argument; `components/time-zone.tsx` knows the viewer's zone.
 *
 * Calendar days without a time (a newsletter day, a chart day) are not
 * instants and do not belong here.
 */

/** Holds `auto:<browser zone>` or `fixed:<picked zone>`, for the first paint. */
export const TIME_ZONE_COOKIE = "un-tz";

/** Shown until the viewer's zone is known. */
export const FALLBACK_TIME_ZONE = "UTC";

export interface TimeZoneSetting {
	/** Auto follows the browser; fixed was picked by hand. */
	mode: "auto" | "fixed";
	zone: string;
}

export type TimeValue = Date | number | string | null | undefined;

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const ZONE_NAME_RE = /^[A-Za-z][\w+\-/]{0,63}$/;
const INPUT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const DAY_MS = 86_400_000;
const NARROW_SPACES_RE = /[\u00a0\u202f]/g;

const FORMATS = {
	/** "12 Dec 2026" */
	date: {
		locale: "en-GB",
		options: { day: "numeric", month: "short", year: "numeric" },
	},
	/** "12 Dec 2026, 19:30" */
	dateTime: {
		locale: "en-GB",
		options: {
			day: "numeric",
			hour: "2-digit",
			hourCycle: "h23",
			minute: "2-digit",
			month: "short",
			year: "numeric",
		},
	},
	/** "12" */
	day: { locale: "en-GB", options: { day: "numeric" } },
	/** "Saturday 12 December at 7:30 pm" or close to it */
	event: {
		locale: "en-SG",
		options: {
			day: "numeric",
			hour: "numeric",
			minute: "2-digit",
			month: "long",
			weekday: "long",
		},
	},
	/** "7:30 pm" */
	eventTime: {
		locale: "en-SG",
		options: { hour: "numeric", minute: "2-digit" },
	},
	/** "December" */
	month: { locale: "en-GB", options: { month: "long" } },
	/** "December 2026" */
	monthYear: { locale: "en-GB", options: { month: "long", year: "numeric" } },
	/** "12 Dec" */
	shortDate: { locale: "en-GB", options: { day: "numeric", month: "short" } },
	/** "12 Dec, 19:30" */
	shortDateTime: {
		locale: "en-GB",
		options: {
			day: "numeric",
			hour: "2-digit",
			hourCycle: "h23",
			minute: "2-digit",
			month: "short",
		},
	},
	/** "Dec 2026" */
	shortMonthYear: {
		locale: "en-US",
		options: { month: "short", year: "numeric" },
	},
	/** "19:30" */
	time: {
		locale: "en-GB",
		options: { hour: "2-digit", hourCycle: "h23", minute: "2-digit" },
	},
	/** "Sat" */
	weekday: { locale: "en-GB", options: { weekday: "short" } },
} satisfies Record<
	string,
	{ locale: string; options: Intl.DateTimeFormatOptions }
>;

export type TimeFormat = keyof typeof FORMATS;

/** True for a zone this runtime knows, such as "Asia/Singapore" or "UTC". */
export function isTimeZone(value: unknown): value is string {
	if (typeof value !== "string" || !ZONE_NAME_RE.test(value)) {
		return false;
	}
	try {
		new Intl.DateTimeFormat("en", { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

/** The zone of this browser (or of the server, when it runs there). */
export function browserTimeZone(): string {
	const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
	return isTimeZone(timeZone) ? timeZone : FALLBACK_TIME_ZONE;
}

/** Every zone a person can pick, in alphabetical order, with UTC first. */
export function timeZoneNames(): string[] {
	const names =
		typeof Intl.supportedValuesOf === "function"
			? Intl.supportedValuesOf("timeZone")
			: [];
	return [
		FALLBACK_TIME_ZONE,
		...names.filter((name) => name !== FALLBACK_TIME_ZONE),
	];
}

/** Reads a cookie value; null when it is missing or not one we wrote. */
export function parseTimeZoneSetting(
	value: string | null | undefined
): TimeZoneSetting | null {
	const [mode, zone, ...rest] = (value ?? "").split(":");
	if (rest.length > 0 || !(mode === "auto" || mode === "fixed")) {
		return null;
	}
	return isTimeZone(zone) ? { mode, zone } : null;
}

export function timeZoneSettingValue({ mode, zone }: TimeZoneSetting): string {
	return `${mode}:${zone}`;
}

/**
 * What this browser should use: a zone picked by hand stays; Auto takes the
 * browser's zone of this moment, so it changes when the person travels.
 */
export function currentTimeZoneSetting(
	saved: string | null | undefined,
	browserZone: string
): TimeZoneSetting {
	const setting = parseTimeZoneSetting(saved);
	return setting?.mode === "fixed"
		? setting
		: { mode: "auto", zone: browserZone };
}

/** The `document.cookie` string that saves a setting for a year. */
export function timeZoneCookie(
	setting: TimeZoneSetting,
	secure: boolean
): string {
	return [
		`${TIME_ZONE_COOKIE}=${timeZoneSettingValue(setting)}`,
		"Path=/",
		`Max-Age=${COOKIE_MAX_AGE}`,
		"SameSite=Lax",
		...(secure ? ["Secure"] : []),
	].join("; ");
}

/** The value of our cookie in a `document.cookie` string. */
export function readTimeZoneCookie(cookies: string): string | null {
	for (const part of cookies.split(";")) {
		const text = part.trim();
		if (text.startsWith(`${TIME_ZONE_COOKIE}=`)) {
			return decodeCookie(text.slice(TIME_ZONE_COOKIE.length + 1));
		}
	}
	return null;
}

function decodeCookie(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

/**
 * True for a day saved without a time, which is stored as midnight UTC. Such
 * a day is the same in every zone, so it must not be moved to one.
 */
export function isPlainDay(value: TimeValue): boolean {
	const date = toValidDate(value);
	return date !== null && date.getTime() % DAY_MS === 0;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(
	locale: string,
	options: Intl.DateTimeFormatOptions,
	zone: string,
	key: string
): Intl.DateTimeFormat {
	const cacheKey = `${key}|${zone}`;
	const known = formatters.get(cacheKey);
	if (known) {
		return known;
	}
	// The zone can come from a cookie, so the cache has a limit.
	if (formatters.size > 500) {
		formatters.clear();
	}
	const made = new Intl.DateTimeFormat(locale, { ...options, timeZone: zone });
	formatters.set(cacheKey, made);
	return made;
}

/** The value as a valid date, or null when it is missing or wrong. */
export function toValidDate(value: TimeValue): Date | null {
	if (value === null || value === undefined || value === "") {
		return null;
	}
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** "GMT+8", "GMT+5:30", "GMT-5" or "UTC": the zone's offset at that moment. */
export function zoneOffsetLabel(value: TimeValue, zone: string): string {
	if (zone === "UTC") {
		return "UTC";
	}
	const date = toValidDate(value) ?? new Date();
	const part = formatter(
		"en-US",
		{ hour: "numeric", timeZoneName: "shortOffset" },
		zone,
		"offset"
	)
		.formatToParts(date)
		.find(({ type }) => type === "timeZoneName");
	return part?.value ?? zone;
}

/** "Singapore time (GMT+8)", "New York time (GMT-5)" or "UTC". */
export function zoneLongLabel(value: TimeValue, zone: string): string {
	const offset = zoneOffsetLabel(value, zone);
	// "Etc/GMT+8" is eight hours behind UTC, so only its offset is shown.
	if (!zone.includes("/") || zone.startsWith("Etc/")) {
		return offset;
	}
	const city = zone.slice(zone.lastIndexOf("/") + 1).replaceAll("_", " ");
	return `${city} time (${offset})`;
}

export interface FormatTimeOptions {
	/** Adds the zone: "GMT+8" (short) or "Singapore time (GMT+8)" (long). */
	zoneName?: "long" | "short";
}

/** One instant as text in a zone; "" when the value is missing or wrong. */
export function formatTime(
	value: TimeValue,
	format: TimeFormat,
	zone: string,
	{ zoneName }: FormatTimeOptions = {}
): string {
	const date = toValidDate(value);
	if (!date) {
		return "";
	}
	const { locale, options } = FORMATS[format];
	// Browsers and servers disagree on the space before "pm"; use a plain one.
	const text = formatter(locale, options, zone, format)
		.format(date)
		.replace(NARROW_SPACES_RE, " ");
	if (zoneName === "short") {
		return `${text} ${zoneOffsetLabel(date, zone)}`;
	}
	return zoneName === "long" ? `${text}, ${zoneLongLabel(date, zone)}` : text;
}

/** The wall clock of a zone, as if it were UTC, in whole seconds. */
function wallClock(time: number, zone: string): number {
	const parts: Record<string, number> = {};
	for (const { type, value } of formatter(
		"en-US",
		{
			day: "numeric",
			hour: "numeric",
			hourCycle: "h23",
			minute: "numeric",
			month: "numeric",
			second: "numeric",
			year: "numeric",
		},
		zone,
		"wall"
	).formatToParts(time)) {
		parts[type] = Number(value);
	}
	return Date.UTC(
		parts.year ?? 0,
		(parts.month ?? 1) - 1,
		parts.day ?? 1,
		parts.hour ?? 0,
		parts.minute ?? 0,
		parts.second ?? 0
	);
}

/** How far a zone is ahead of UTC at an instant, in milliseconds. */
function zoneOffset(time: number, zone: string): number {
	return wallClock(time, zone) - Math.floor(time / 1000) * 1000;
}

/** The value of a datetime-local input for an instant; "" when it is wrong. */
export function isoToZonedInput(value: TimeValue, zone: string): string {
	const date = toValidDate(value);
	return date
		? new Date(wallClock(date.getTime(), zone)).toISOString().slice(0, 16)
		: "";
}

/**
 * A datetime-local value, read as wall time in `zone`, as a UTC instant.
 * Undefined when it is empty or not a real date. A time the clocks skip
 * moves forward; a time they repeat means the first of the two.
 */
export function zonedInputToIso(
	value: string,
	zone: string
): string | undefined {
	const match = INPUT_RE.exec(value.trim());
	if (!match) {
		return;
	}
	const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = match
		.slice(1)
		.map((part) => Number(part ?? 0));
	const wall = Date.UTC(year, month - 1, day, hour, minute, second);
	const written = new Date(wall).toISOString();
	if (!written.startsWith(value.trim().slice(0, 16))) {
		return;
	}
	const before = zoneOffset(wall - DAY_MS, zone);
	const after = zoneOffset(wall + DAY_MS, zone);
	const offset =
		[before, after].find((ahead) => zoneOffset(wall - ahead, zone) === ahead) ??
		before;
	return new Date(wall - offset).toISOString();
}

/** The same instant, written for another zone. Anything unreadable stays. */
export function moveZonedInput(
	value: string,
	from: string,
	to: string
): string {
	const iso = zonedInputToIso(value, from);
	return iso ? isoToZonedInput(iso, to) : value;
}

/** The day of an instant in a zone as "2026-12-12"; "" when it is wrong. */
export function zonedDayKey(value: TimeValue, zone: string): string {
	return isoToZonedInput(value, zone).slice(0, 10);
}

/** Whole calendar days from one instant to another, as seen in a zone. */
export function zonedDaysBetween(
	from: TimeValue,
	to: TimeValue,
	zone: string
): number {
	const start = Date.parse(zonedDayKey(from, zone));
	const end = Date.parse(zonedDayKey(to, zone));
	return Math.round((end - start) / DAY_MS);
}
