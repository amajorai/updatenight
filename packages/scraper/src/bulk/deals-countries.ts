import { COUNTRY_TLD_LENGTH, TRAILING_DOT_RE } from "./deals-links.ts";

/** The country value of a deal that is valid in every country. */
export const WORLDWIDE_COUNTRY = "WW";
export const SEA_COUNTRY_CODES = [
	"SG",
	"MY",
	"ID",
	"TH",
	"PH",
	"VN",
	"BN",
	"KH",
	"LA",
	"MM",
	"TL",
] as const;

/** A local currency in a price, and the one country that uses it. */
const CURRENCY_PATTERNS: ReadonlyArray<{ country: string; re: RegExp }> = [
	{ country: "SG", re: /\bS\$\s?\d|\bSGD\b/ },
	{ country: "MY", re: /\bRM\s?\d|\bMYR\b/ },
	{ country: "ID", re: /\bRp\.?\s?\d|\bIDR\b/ },
	{ country: "TH", re: /฿\s?\d|\bTHB\b/ },
	{ country: "PH", re: /₱\s?\d|\bPHP\s?\d{1,3}(?:,\d{3})+/ },
	{ country: "VN", re: /\d\s?₫|₫\s?\d|\bVND\b/ },
	{ country: "IN", re: /₹\s?\d|\bINR\b/ },
	{ country: "GB", re: /£\s?\d|\bGBP\b/ },
	{ country: "AU", re: /\bA\$\s?\d|\bAUD\b/ },
	{ country: "CA", re: /\bC\$\s?\d|\bCAD\b/ },
	{ country: "NZ", re: /\bNZ\$\s?\d|\bNZD\b/ },
	{ country: "HK", re: /\bHK\$\s?\d|\bHKD\b/ },
	{ country: "JP", re: /\bJPY\b/ },
	{ country: "KR", re: /₩\s?\d|\bKRW\b/ },
	{ country: "BR", re: /\bR\$\s?\d|\bBRL\b/ },
];

const VALID_IN_RE =
	/\b(?:valid|available|applies|applicable|offered|eligible|only)\s+(?:only\s+)?(?:in|to\s+(?:customers|users|residents|buyers)\s+in|for\s+(?:customers|users|residents|buyers)\s+(?:in|from|of))\s+((?:the\s+)?[A-Z][\w.-]*(?:(?:,\s*|\s+and\s+|\s*&\s*|\s+)(?:the\s+)?[A-Z][\w.-]*){0,10})/g;
const WORLDWIDE_RE =
	/\b(?:valid|available|applies)\s+(?:worldwide|globally|everywhere|in\s+all\s+countries)\b/i;

/** Country names a "valid in" text may use, to ISO 3166 alpha-2 codes. */
const COUNTRY_NAME_PATTERNS: ReadonlyArray<{
	codes: readonly string[];
	re: RegExp;
}> = [
	{ codes: SEA_COUNTRY_CODES, re: /\b(?:south[-\s]?east\s+asia|sea)\b/i },
	{ codes: ["SG"], re: /\bsingapore\b/i },
	{ codes: ["MY"], re: /\bmalaysia\b/i },
	{ codes: ["ID"], re: /\bindonesia\b/i },
	{ codes: ["TH"], re: /\bthailand\b/i },
	{ codes: ["PH"], re: /\bphilippines\b/i },
	{ codes: ["VN"], re: /\bviet\s?nam\b/i },
	{ codes: ["BN"], re: /\bbrunei\b/i },
	{ codes: ["KH"], re: /\bcambodia\b/i },
	{ codes: ["MM"], re: /\bmyanmar\b/i },
	{ codes: ["US"], re: /\bunited\s+states\b|\bUSA?\b|\bU\.S\.(?:A\.)?/ },
	{ codes: ["GB"], re: /\bunited\s+kingdom\b|\bUK\b|\bgreat\s+britain\b/i },
	{ codes: ["CA"], re: /\bcanada\b/i },
	{ codes: ["AU"], re: /\baustralia\b/i },
	{ codes: ["NZ"], re: /\bnew\s+zealand\b/i },
	{ codes: ["IN"], re: /\bindia\b/i },
	{ codes: ["JP"], re: /\bjapan\b/i },
	{ codes: ["KR"], re: /\bsouth\s+korea\b|\bkorea\b/i },
	{ codes: ["HK"], re: /\bhong\s+kong\b/i },
	{ codes: ["TW"], re: /\btaiwan\b/i },
	{ codes: ["CN"], re: /\bchina\b/i },
	{ codes: ["DE"], re: /\bgermany\b/i },
	{ codes: ["FR"], re: /\bfrance\b/i },
	{ codes: ["BR"], re: /\bbrazil\b/i },
];

/**
 * Two-letter top level domains that tech companies use for their sound, not
 * their country (.io, .ai, .co, .so ...). They say nothing about a market.
 */
const VANITY_COUNTRY_TLDS = new Set([
	"ac",
	"ai",
	"am",
	"cc",
	"cf",
	"co",
	"cx",
	"eu",
	"fm",
	"ga",
	"gd",
	"gg",
	"gl",
	"gq",
	"im",
	"io",
	"is",
	"la",
	"lc",
	"ly",
	"md",
	"me",
	"ml",
	"ms",
	"nu",
	"pw",
	"re",
	"rs",
	"sh",
	"so",
	"st",
	"tk",
	"to",
	"tv",
	"vc",
	"ws",
]);
const COUNTRY_TLD_ALIASES: Record<string, string> = { uk: "GB" };

/** The single local currency of the prices on a page, as its country. */
export function currencyCountry(text: string): string | undefined {
	const countries = CURRENCY_PATTERNS.filter(({ re }) => re.test(text)).map(
		({ country }) => country
	);
	return countries.length === 1 ? countries[0] : undefined;
}

/** Countries a "valid in ..." text names, ["WW"] for "valid worldwide". */
export function validInCountries(text: string): string[] {
	if (WORLDWIDE_RE.test(text)) {
		return [WORLDWIDE_COUNTRY];
	}
	const codes = new Set<string>();
	for (const match of text.matchAll(VALID_IN_RE)) {
		const segment = match[1] ?? "";
		for (const { codes: names, re } of COUNTRY_NAME_PATTERNS) {
			if (re.test(segment)) {
				for (const code of names) {
					codes.add(code);
				}
			}
		}
	}
	return [...codes];
}

/** The country of a country-code domain (.sg, .com.my, .co.uk), if any. */
export function countryFromHost(hostname: string): string | undefined {
	const tld = hostname
		.toLowerCase()
		.replace(TRAILING_DOT_RE, "")
		.split(".")
		.at(-1);
	if (!tld || tld.length !== COUNTRY_TLD_LENGTH) {
		return;
	}
	if (VANITY_COUNTRY_TLDS.has(tld)) {
		return;
	}
	return COUNTRY_TLD_ALIASES[tld] ?? tld.toUpperCase();
}

/**
 * Countries of a scraped deal. There is no owner input for scraped deals,
 * so: the "valid in" text, else the country domain, else the single local
 * currency of the prices, else worldwide.
 */
export function tagDealCountries(input: {
	currencyCountry?: string;
	hostname: string;
	validIn: readonly string[];
}): string[] {
	if (input.validIn.length > 0) {
		return [...input.validIn];
	}
	const fromHost = countryFromHost(input.hostname);
	if (fromHost) {
		return [fromHost];
	}
	return input.currencyCountry ? [input.currencyCountry] : [WORLDWIDE_COUNTRY];
}
