/** Country picker order and the country rule of the public /deals page. */
import { SEA_COUNTRIES, WORLDWIDE } from "@updatenight/types/deals";
import {
	DEFAULT_COUNTRY,
	type DealView,
	normalizeCountry,
} from "./deals-filters";

// Picker order: Singapore, Malaysia, the rest of Southeast Asia, then the
// United States and the United Kingdom, then every other country by name.
const PRIORITY_COUNTRIES: readonly string[] = [...SEA_COUNTRIES, "US", "GB"];

/** The quick picks next to Singapore, in the Designer's order. */
export const QUICK_COUNTRIES: readonly string[] = [
	"MY",
	"ID",
	"PH",
	"TH",
	"VN",
];

/** Shown under "More" even before any deal names them. */
const DEFAULT_MORE_COUNTRIES: readonly string[] = [
	"US",
	"GB",
	"AU",
	"IN",
	"JP",
];

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string): string {
	if (code === WORLDWIDE) {
		return "Worldwide";
	}
	try {
		return regionNames.of(code) ?? code;
	} catch {
		return code;
	}
}

/**
 * Country codes for the picker: the fixed priority list first, then the
 * other given codes sorted by English name. "WW" and duplicates are left
 * out (the picker shows Worldwide as its own option).
 */
export function orderCountries(extra: Iterable<string> = []): string[] {
	const others = new Set<string>();
	for (const raw of extra) {
		const code = normalizeCountry(raw);
		if (code && code !== WORLDWIDE && !PRIORITY_COUNTRIES.includes(code)) {
			others.add(code);
		}
	}
	const sortedOthers = [...others].sort((a, b) =>
		countryName(a).localeCompare(countryName(b), "en")
	);
	return [...PRIORITY_COUNTRIES, ...sortedOthers];
}

/**
 * The "More" menu of the picker: the smaller Southeast Asian markets when a
 * campaign or deal names them, then the United States and the United
 * Kingdom, then the other countries by name. Singapore and the quick picks
 * are not repeated, and the chosen country is always in the list.
 */
export function moreCountries(
	extra: Iterable<string> = [],
	chosen?: string
): string[] {
	const named = new Set<string>();
	for (const raw of [...extra, ...(chosen ? [chosen] : [])]) {
		const code = normalizeCountry(raw);
		if (code) {
			named.add(code);
		}
	}
	const shown = new Set([DEFAULT_COUNTRY, ...QUICK_COUNTRIES, WORLDWIDE]);
	const sea: readonly string[] = SEA_COUNTRIES;
	return orderCountries([...named, ...DEFAULT_MORE_COUNTRIES]).filter(
		(code) =>
			!shown.has(code) &&
			(named.has(code) ||
				DEFAULT_MORE_COUNTRIES.includes(code) ||
				!sea.includes(code))
	);
}

/**
 * The country rule: a deal shows for a country when it is tagged with that
 * country or with Worldwide. Without a country every deal shows; with
 * "WW" only worldwide deals show.
 */
export function dealMatchesCountry(
	deal: Pick<DealView, "countries">,
	country: string | undefined
): boolean {
	if (!country) {
		return true;
	}
	const codes = deal.countries.map((code) => code.toUpperCase());
	return codes.includes(country) || codes.includes(WORLDWIDE);
}
