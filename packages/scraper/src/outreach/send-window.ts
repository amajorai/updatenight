/**
 * The send window (TARGETING section 6): 09:00 to 11:00 on weekdays in the
 * recipient's time zone. When the site's country gives no single time
 * zone, the region's SGT window is used: 10:00 for Asia, 15:00 for Europe,
 * 22:00 for the Americas, each two hours long.
 */
import { isSgtWeekday, sgtMinuteOfDay } from "./time.ts";
import type { SendRegion } from "./types.ts";

const WINDOW_START_MINUTE = 9 * 60;
const WINDOW_END_MINUTE = 11 * 60;
const WINDOW_LENGTH_MINUTES = WINDOW_END_MINUTE - WINDOW_START_MINUTE;

/** SGT start of each region's window, in minutes after midnight. */
const REGION_SGT_START: Record<SendRegion, number> = {
	asia: 10 * 60,
	europe: 15 * 60,
	americas: 22 * 60,
};

const WEEKDAYS = new Set(["Mon", "Tue", "Wed", "Thu", "Fri"]);

/** Single-zone countries by ISO code, for the recipient's local time. */
const COUNTRY_ZONES: Record<string, string> = {
	AE: "Asia/Dubai",
	BE: "Europe/Brussels",
	CH: "Europe/Zurich",
	CZ: "Europe/Prague",
	DK: "Europe/Copenhagen",
	EE: "Europe/Tallinn",
	FI: "Europe/Helsinki",
	FR: "Europe/Paris",
	GB: "Europe/London",
	HK: "Asia/Hong_Kong",
	IE: "Europe/Dublin",
	IL: "Asia/Jerusalem",
	IN: "Asia/Kolkata",
	IT: "Europe/Rome",
	JP: "Asia/Tokyo",
	KR: "Asia/Seoul",
	MY: "Asia/Kuala_Lumpur",
	NL: "Europe/Amsterdam",
	NO: "Europe/Oslo",
	NZ: "Pacific/Auckland",
	PH: "Asia/Manila",
	PL: "Europe/Warsaw",
	PT: "Europe/Lisbon",
	SE: "Europe/Stockholm",
	SG: "Asia/Singapore",
	TH: "Asia/Bangkok",
	TW: "Asia/Taipei",
	UA: "Europe/Kyiv",
	VN: "Asia/Ho_Chi_Minh",
};

const EUROPE = new Set([
	"AL",
	"AT",
	"BA",
	"BE",
	"BG",
	"CH",
	"CY",
	"CZ",
	"DE",
	"DK",
	"EE",
	"ES",
	"FI",
	"FR",
	"GB",
	"GR",
	"HR",
	"HU",
	"IE",
	"IS",
	"IT",
	"LI",
	"LT",
	"LU",
	"LV",
	"MD",
	"ME",
	"MK",
	"MT",
	"NL",
	"NO",
	"PL",
	"PT",
	"RO",
	"RS",
	"SE",
	"SI",
	"SK",
	"UA",
	"UK",
]);
const AMERICAS = new Set([
	"AR",
	"BO",
	"BR",
	"CA",
	"CL",
	"CO",
	"CR",
	"DO",
	"EC",
	"GT",
	"HN",
	"JM",
	"MX",
	"NI",
	"PA",
	"PE",
	"PR",
	"PY",
	"SV",
	"US",
	"UY",
	"VE",
]);

/** The IANA zone of a single-zone country, or null. */
export function zoneForCountry(country: string | null): string | null {
	return country ? (COUNTRY_ZONES[country.toUpperCase()] ?? null) : null;
}

/** The send region of a country; unknown countries count as Asia. */
export function regionForCountry(country: string | null): SendRegion {
	const code = country?.toUpperCase() ?? "";
	if (EUROPE.has(code)) {
		return "europe";
	}
	if (AMERICAS.has(code)) {
		return "americas";
	}
	return "asia";
}

function isValidZone(zone: string): boolean {
	try {
		new Intl.DateTimeFormat("en-US", { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}

function localClock(
	at: Date,
	zone: string
): { minute: number; weekday: string } {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: zone,
		weekday: "short",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).formatToParts(at);
	const part = (type: string) =>
		parts.find((item) => item.type === type)?.value ?? "";
	return {
		weekday: part("weekday"),
		minute: Number(part("hour")) * 60 + Number(part("minute")),
	};
}

/** True when `at` is inside the recipient's send window. */
export function inSendWindow(
	at: Date,
	recipient: {
		country: string | null;
		region: SendRegion;
		timezone?: string | null;
	}
): boolean {
	const zone = recipient.timezone ?? zoneForCountry(recipient.country);
	if (zone && isValidZone(zone)) {
		const clock = localClock(at, zone);
		return (
			WEEKDAYS.has(clock.weekday) &&
			clock.minute >= WINDOW_START_MINUTE &&
			clock.minute < WINDOW_END_MINUTE
		);
	}
	const start = REGION_SGT_START[recipient.region];
	const minute = sgtMinuteOfDay(at);
	return (
		isSgtWeekday(at) &&
		minute >= start &&
		minute < start + WINDOW_LENGTH_MINUTES
	);
}
