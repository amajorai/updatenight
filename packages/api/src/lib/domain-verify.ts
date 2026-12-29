import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { headMetas } from "./domain-proof-tag.ts";
import { isUnprovableHost, onSharedHost } from "./shared-hosts.ts";

/**
 * Domain verification: a team proves it runs a domain by putting a token
 * where only the domain's owner can. Three places count, any one is enough:
 *
 * - a DNS TXT record `updatenight-verification=<token>` on the domain itself
 *   or on `_updatenight.<domain>`;
 * - a `<meta name="updatenight-verification" content="<token>">` tag on the
 *   home page (https://<domain>/ or https://www.<domain>/);
 * - a file https://<domain>/.well-known/updatenight-verification.txt that
 *   holds the token.
 *
 * On hosts that many people share fewer places count (proofPlaces).
 *
 * The readers are passed in, so tests run without the network.
 */

export const RECORD_PREFIX = "updatenight-verification";
export const DNS_SUBDOMAIN = "_updatenight";
export const WELL_KNOWN_PATH = "/.well-known/updatenight-verification.txt";

export type DomainProofMethod = "dns" | "meta" | "file";

const LABEL_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const TLD_RE = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const TOKEN_RE = /^[a-f0-9]{32}$/;
const TRAILING_DOT_RE = /\.$/;
const IPV6_BRACKETS_RE = /^\[|\]$/g;
const LINE_BREAK_RE = /\r?\n/;

/**
 * The domain someone typed, as the host name we check: lower case, no
 * scheme, path, port or leading "www.". Null when it is not a public domain
 * name (an IP address, localhost, one label, a bad label).
 */
export function normalizeDomain(input: string): string | null {
	const raw = input.trim().toLowerCase();
	if (raw === "" || raw.length > 300) {
		return null;
	}
	let host: string;
	try {
		host = new URL(raw.includes("://") ? raw : `https://${raw}`).hostname;
	} catch {
		return null;
	}
	host = host.replace(TRAILING_DOT_RE, "");
	if (host.startsWith("www.")) {
		host = host.slice(4);
	}
	if (host.length > 253 || isIP(host.replace(IPV6_BRACKETS_RE, "")) !== 0) {
		return null;
	}
	const labels = host.split(".");
	if (labels.length < 2 || !labels.every((label) => LABEL_RE.test(label))) {
		return null;
	}
	const tld = labels.at(-1) ?? "";
	if (!TLD_RE.test(tld) || ["local", "localhost", "internal"].includes(tld)) {
		return null;
	}
	return host;
}

/** A fresh random token. */
export function newDomainToken(): string {
	return randomBytes(16).toString("hex");
}

/** The whole TXT record, meta content or file line, as the team copies it. */
export function proofValue(token: string): string {
	return `${RECORD_PREFIX}=${token}`;
}

/** True when `host` is the domain or one of its subdomains. */
export function hostOnDomain(host: string, domain: string): boolean {
	const clean = host.toLowerCase().replace(TRAILING_DOT_RE, "");
	return clean === domain || clean.endsWith(`.${domain}`);
}

/** The host of a website address, or null. */
export function websiteHost(website: string | null | undefined): string | null {
	if (!website) {
		return null;
	}
	try {
		return new URL(website.includes("://") ? website : `https://${website}`)
			.hostname;
	} catch {
		return null;
	}
}

/** True when a TXT answer (chunks per record) holds the token. */
export function txtHasToken(records: string[][], token: string): boolean {
	const wanted = proofValue(token);
	return records.some((chunks) => chunks.join("").trim() === wanted);
}

/** True when the head of an HTML page has the meta tag with the token. */
export function htmlHasToken(html: string, token: string): boolean {
	return headMetas(html).some((meta) => {
		const content = meta.get("content")?.trim();
		return (
			meta.get("name")?.trim() === RECORD_PREFIX &&
			(content === token || content === proofValue(token))
		);
	});
}

/** True when the well-known file holds the token, alone or as the record. */
export function fileHasToken(text: string, token: string): boolean {
	return text
		.split(LINE_BREAK_RE)
		.map((line) => line.trim())
		.some((line) => line === token || line === proofValue(token));
}

export interface ProofPlaces {
	/** Names whose TXT records count. */
	dnsNames: string[];
	/** Home pages whose meta tag counts; without one the file does not either. */
	homeUrls: string[];
}

/**
 * Where a proof of this domain counts. "www" or "_updatenight" under a shared
 * host can be a customer's own subdomain, so there only the name itself does.
 * The shared host as a whole belongs to whoever runs its DNS, not to a page
 * on it.
 */
export function proofPlaces(domain: string): ProofPlaces {
	if (isUnprovableHost(domain)) {
		return { dnsNames: [domain], homeUrls: [] };
	}
	if (onSharedHost(domain)) {
		return { dnsNames: [domain], homeUrls: [`https://${domain}/`] };
	}
	return {
		dnsNames: [domain, `${DNS_SUBDOMAIN}.${domain}`],
		homeUrls: [`https://${domain}/`, `https://www.${domain}/`],
	};
}

export interface DomainReaders {
	/** A public page as text; throws when it cannot be read. */
	fetchText: (
		url: string,
		accept: readonly string[],
		allowHost: (host: string) => boolean
	) => Promise<string>;
	/** TXT records of a name; an empty list when it has none. */
	resolveTxt: (name: string) => Promise<string[][]>;
}

export interface DomainCheck {
	method: DomainProofMethod | null;
	ok: boolean;
}

async function quietly<T>(work: () => Promise<T>, fallback: T): Promise<T> {
	try {
		return await work();
	} catch {
		return fallback;
	}
}

/** Looks for the token in DNS first, then the file, then the home page. */
export async function checkDomain(
	domain: string,
	token: string,
	readers: DomainReaders
): Promise<DomainCheck> {
	if (!TOKEN_RE.test(token)) {
		return { ok: false, method: null };
	}
	const { dnsNames, homeUrls } = proofPlaces(domain);
	for (const name of dnsNames) {
		const records = await quietly(() => readers.resolveTxt(name), []);
		if (txtHasToken(records, token)) {
			return { ok: true, method: "dns" };
		}
	}
	if (homeUrls.length === 0) {
		return { ok: false, method: null };
	}
	// Redirects may stay on the domain, and on a shared host on that one name.
	const shared = onSharedHost(domain);
	const onDomain = (host: string) =>
		shared ? host === domain : hostOnDomain(host, domain);
	const file = await quietly(
		() =>
			readers.fetchText(
				`https://${domain}${WELL_KNOWN_PATH}`,
				["text/plain"],
				onDomain
			),
		""
	);
	if (fileHasToken(file, token)) {
		return { ok: true, method: "file" };
	}
	for (const home of homeUrls) {
		const html = await quietly(
			() => readers.fetchText(home, ["text/html"], onDomain),
			""
		);
		if (htmlHasToken(html, token)) {
			return { ok: true, method: "meta" };
		}
	}
	return { ok: false, method: null };
}

/** How long a verified domain waits for its next check. */
export const RECHECK_OK_MS = 24 * 60 * 60 * 1000;
/** A verified domain whose proof was missing once is read again sooner. */
export const RECHECK_MISS_MS = 60 * 60 * 1000;
/** Misses in a row that take the badge away. */
export const MISSES_TO_LAPSE = 2;

export interface CheckOutcome {
	failCount: number;
	nextCheckAt: Date | null;
	status: "pending" | "verified" | "lapsed";
}

/**
 * The state after a check. A pending domain turns verified on the first
 * find. A verified one keeps its badge through one miss (a DNS hiccup, a
 * deploy) and loses it on the second in a row. A lapsed or pending domain
 * is only checked again when the team asks.
 */
export function nextState(
	current: { failCount: number; status: string },
	check: DomainCheck,
	now: Date
): CheckOutcome {
	if (check.ok) {
		return {
			status: "verified",
			failCount: 0,
			nextCheckAt: new Date(now.getTime() + RECHECK_OK_MS),
		};
	}
	if (current.status !== "verified") {
		return {
			status: current.status === "lapsed" ? "lapsed" : "pending",
			failCount: current.failCount + 1,
			nextCheckAt: null,
		};
	}
	const misses = current.failCount + 1;
	if (misses >= MISSES_TO_LAPSE) {
		return { status: "lapsed", failCount: misses, nextCheckAt: null };
	}
	return {
		status: "verified",
		failCount: misses,
		nextCheckAt: new Date(now.getTime() + RECHECK_MISS_MS),
	};
}
