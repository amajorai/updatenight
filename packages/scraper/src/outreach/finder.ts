/**
 * The P1 target finder: published, unclaimed entries in our own directory
 * whose website lists a contact, press or partnerships address. It reads
 * only the project's own website (home page plus up to three contact,
 * about, press or partner pages it links to) through the SSRF-safe,
 * robots-polite page reader. Never GitHub, never package files, never
 * security.txt, never a guessed or bought address. Each address found is
 * vetted like an import row and queued or rejected with its reason.
 *
 * P2 targets (projects we do not list yet) come from GTM's CSV, because
 * their category must come from GTM's fixed list, not from a guess.
 */

import { registrableDomain } from "../bulk/deals-rules.ts";
import { addressRejection, emailDomain, siteCountry } from "./address.ts";
import { sourceUrlRejection } from "./checks.ts";
import {
	contactPageLinks,
	type FoundAddress,
	findAddresses,
} from "./contact-page.ts";
import { type DirectoryEntry, listingUrlFor } from "./directory.ts";
import { saveTarget } from "./queue.ts";
import { regionForCountry } from "./send-window.ts";
import type { ContactPurpose, OutreachTargetData } from "./types.ts";
import { type VetDeps, vetTarget } from "./vet.ts";

/** Contact first, then partnerships, then press (TEMPLATES footer order). */
const PURPOSE_ORDER: ContactPurpose[] = ["contact", "partnerships", "press"];
export const FINDER_BATCH = 15;

/** Published, unclaimed entries with a website, in id order after `cursor`. */
export interface FinderSource {
	/** True when the domain already has an outreach target of any status. */
	domainTargeted(domain: string): Promise<boolean>;
	p1Entries(cursor: string | null, limit: number): Promise<DirectoryEntry[]>;
}

export interface FinderResult {
	checked: number;
	cursor: string | null;
	noAddress: number;
	queued: number;
	rejected: number;
}

interface Found {
	address: FoundAddress;
	pageUrl: string;
}

function siteOf(homepageUrl: string | null): URL | null {
	try {
		const url = homepageUrl ? new URL(homepageUrl) : null;
		return url?.protocol === "https:" ? url : null;
	} catch {
		return null;
	}
}

/** The best usable address on the site's own pages, or null. */
async function findSiteAddress(
	deps: VetDeps,
	site: URL,
	domain: string
): Promise<Found | null> {
	const home = await deps.pages.read(site.href).catch(() => null);
	if (home === null) {
		return null;
	}
	const pages: { html: string; url: string }[] = [
		{ html: home, url: site.href },
	];
	for (const link of contactPageLinks(home, site.href)) {
		if (sourceUrlRejection(link, domain) === null) {
			const html = await deps.pages.read(link).catch(() => null);
			if (html !== null) {
				pages.push({ html, url: link });
			}
		}
	}
	const country = siteCountry(site.hostname);
	const usable: Found[] = [];
	for (const page of pages) {
		for (const address of findAddresses(page.html)) {
			const allowed =
				address.purpose !== null &&
				addressRejection({
					country,
					email: address.email,
					personInvited: address.personInvited,
					site: domain,
				}) === null;
			if (allowed) {
				usable.push({ address, pageUrl: page.url });
			}
		}
	}
	const rank = (found: Found) =>
		PURPOSE_ORDER.indexOf(found.address.purpose ?? "contact");
	return usable.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

function draftFor(
	entry: DirectoryEntry,
	found: Found,
	deps: VetDeps,
	site: URL
): OutreachTargetData {
	const country = siteCountry(site.hostname);
	return {
		segment: "P1",
		project: entry.name,
		company: null,
		greeting: `${entry.name} team`,
		email: found.address.email,
		domain: emailDomain(found.address.email),
		emailSourceUrl: found.pageUrl,
		emailSourceText: found.address.context,
		emailReadAt: deps.now,
		contactPurpose: found.address.purpose ?? "contact",
		country,
		timezone: null,
		region: regionForCountry(country),
		foundVia: "your website",
		category: entry.categoryName,
		categoryUrl: null,
		listingUrl: listingUrlFor(entry, deps.config.publicSiteUrl),
		entryId: entry.id,
		views30d: null,
		extra: {},
	};
}

/** One finder pass over the next batch of P1 entries. */
export async function runFinder(
	deps: VetDeps & { source: FinderSource },
	cursor: string | null
): Promise<FinderResult> {
	const entries = await deps.source.p1Entries(cursor, FINDER_BATCH);
	const result: FinderResult = {
		checked: 0,
		cursor: entries.at(-1)?.id ?? null,
		noAddress: 0,
		queued: 0,
		rejected: 0,
	};
	for (const entry of entries) {
		const site = siteOf(entry.homepageUrl);
		const domain = site ? registrableDomain(site.hostname.toLowerCase()) : null;
		const usable =
			site &&
			domain &&
			sourceUrlRejection(site.href, domain) === null &&
			!(await deps.source.domainTargeted(domain));
		if (!(usable && site && domain)) {
			continue;
		}
		result.checked++;
		const found = await findSiteAddress(deps, site, domain);
		if (!found) {
			result.noAddress++;
			continue;
		}
		const draft = draftFor(entry, found, deps, site);
		const vetted = await vetTarget(deps, draft);
		const saved = await saveTarget(deps.store, {
			data: vetted.ok ? vetted.data : draft,
			origin: "finder",
			reason: vetted.ok ? null : vetted.reason,
		});
		if (saved.status === "queued") {
			result.queued++;
		} else {
			result.rejected++;
		}
	}
	await deps.store.logEvent(
		"finder",
		`P1 finder: ${result.checked} sites read, ${result.queued} queued, ${result.rejected} rejected, ${result.noAddress} without a usable address`
	);
	return result;
}
