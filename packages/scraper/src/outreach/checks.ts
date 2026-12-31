/**
 * The checks every address passes at queue time and again right before
 * each send (TARGETING sections 3 to 5): mail domain, suppression,
 * membership, claimed domains, hand exclusions, the 30-day domain rule,
 * and the source page still showing the address with the same text.
 */

import { RobotsBlockedError } from "../bulk/deals-fetch.ts";
import { splitAddress } from "./address.ts";
import { DAY_MS, DOMAIN_COOLDOWN_DAYS, SOURCE_MAX_AGE_DAYS } from "./config.ts";
import {
	type FoundAddress,
	findAddresses,
	isCodeOrSecurityPath,
	pageForbidsOutreach,
	pageStillHas,
	pageText,
} from "./contact-page.ts";
import { checkMx, isDisposableDomain, type MxResolver } from "./mx.ts";
import type { OutreachStore } from "./store.ts";
import type { OutreachState } from "./types.ts";

/** Reads a public page through the SSRF-safe, robots-polite fetcher. */
export interface PageReader {
	/** The page's HTML; throws when it cannot be read. */
	read(url: string): Promise<string>;
}

const GONE_STATUSES = new Set([404, 410]);
/** Client errors that say "later", not "no". */
const LATER_STATUSES = new Set([408, 425, 429]);

function statusOf(error: unknown): number | null {
	const status = (error as { status?: unknown } | null)?.status;
	return typeof status === "number" ? status : null;
}

/** True when the site answered that the page does not exist. */
export function pageIsGone(error: unknown): boolean {
	return GONE_STATUSES.has(statusOf(error) ?? 0);
}

/**
 * True when a page could not be read for a reason that can pass: the server
 * failed or was busy, its name did not resolve, its robots.txt could not be
 * read, or the connection broke (a system error, whose code starts with "E").
 */
function mayPass(error: unknown): boolean {
	if (error instanceof RobotsBlockedError) {
		return error.temporary;
	}
	const status = statusOf(error);
	if (status !== null) {
		return status >= 500 || LATER_STATUSES.has(status);
	}
	const code = (error as { code?: unknown } | null)?.code;
	return typeof code === "string" && (code === "dns" || code.startsWith("E"));
}

/** Hosts an address may never come from (TARGETING section 2). */
const FORBIDDEN_SOURCE_HOST_RE =
	/(?:^|\.)(?:github\.com|github\.io|githubusercontent\.com|gitlab\.com|bitbucket\.org|npmjs\.com|pypi\.org|linkedin\.com|crates\.io)$/i;

/** Why a source URL may not be used, or null. */
export function sourceUrlRejection(
	url: string,
	site: string | null
): string | null {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return "source URL is not a URL";
	}
	if (parsed.protocol !== "https:") {
		return "source URL is not https";
	}
	if (FORBIDDEN_SOURCE_HOST_RE.test(parsed.hostname)) {
		return "source is not the project's own website";
	}
	if (isCodeOrSecurityPath(url)) {
		return "source is a code, package or security.txt file";
	}
	const host = parsed.hostname.toLowerCase();
	if (site && host !== site && !host.endsWith(`.${site}`)) {
		return "source page is not on the address's own domain";
	}
	return null;
}

/** Why the address's mail domain fails, or null when it passes. */
export async function mailDomainRejection(
	email: string,
	resolver?: MxResolver
): Promise<string | null> {
	const { domain } = splitAddress(email);
	if (isDisposableDomain(domain)) {
		return "disposable mail domain";
	}
	const mx = await checkMx(domain, resolver);
	if (mx === "no-mx") {
		return "domain has no MX record";
	}
	return mx === "error" ? MX_FAILED_REASON : null;
}

/** The mail domain could not be looked up; the next try may work. */
export const MX_FAILED_REASON = "MX lookup failed";

/** Why this address may not get mail now, or null when it may. */
export async function exclusionReason(
	store: OutreachStore,
	state: OutreachState,
	input: {
		domain: string;
		email: string;
		emailHash: string;
		firstEmail: boolean;
		now: Date;
	}
): Promise<string | null> {
	if (await store.isSuppressed(input.emailHash, input.domain)) {
		return "on the suppression list";
	}
	if (await store.isMember(input.email)) {
		return "already an Update Night member";
	}
	if (await store.domainClaimed(input.domain)) {
		return "domain has claimed a publisher, org or brand";
	}
	if (state.excludedDomains.includes(input.domain)) {
		return "domain excluded by hand";
	}
	if (input.firstEmail) {
		const since = new Date(input.now.getTime() - DOMAIN_COOLDOWN_DAYS * DAY_MS);
		if (await store.domainContactedSince(input.domain, since)) {
			return "domain contacted in the last 30 days";
		}
	}
	return null;
}

/** True when the source page was read too long ago for a first send. */
export function sourceIsStale(readAt: Date, now: Date): boolean {
	return now.getTime() - readAt.getTime() > SOURCE_MAX_AGE_DAYS * DAY_MS;
}

export type SourceCheck =
	/** `later`: the page could not be read now, which says nothing about it. */
	| { later: boolean; ok: false; reason: string }
	| { found: FoundAddress; html: string; ok: true };

/**
 * Re-reads the source page and confirms the address and the exact text
 * around it are still there, and that the page does not forbid outreach.
 */
export async function recheckSource(
	pages: PageReader,
	input: { email: string; sourceText: string; sourceUrl: string }
): Promise<SourceCheck> {
	let html: string;
	try {
		html = await pages.read(input.sourceUrl);
	} catch (error) {
		const detail = error instanceof Error ? error.message : "read failed";
		return {
			later: mayPass(error),
			ok: false,
			reason: `source page unreadable (${detail.slice(0, 120)})`,
		};
	}
	if (pageForbidsOutreach(pageText(html))) {
		return {
			later: false,
			ok: false,
			reason: "source page says no sales, marketing or unsolicited mail",
		};
	}
	const found = findAddresses(html).find((item) => item.email === input.email);
	if (!found) {
		return {
			later: false,
			ok: false,
			reason: "address no longer on the source page",
		};
	}
	if (!pageStillHas(html, input.sourceText)) {
		return {
			later: false,
			ok: false,
			reason: "source text no longer on the page",
		};
	}
	return { ok: true, found, html };
}
