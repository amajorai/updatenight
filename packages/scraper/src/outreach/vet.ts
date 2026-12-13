/**
 * Vets one would-be target before it is queued, for both the finder and
 * GTM's CSV import: the address and its source page (re-read now through
 * the SSRF-safe fetcher, exact text still there, labelled for contact,
 * press or partnerships), the mail domain, every exclusion, the directory
 * facts the email states (filled from our own data), and both emails
 * rendering cleanly. Only P1 and P2 targets can be vetted: the other
 * segments' facts (advisories, launches, perks, jobs) have no checks here.
 */

import { registrableDomain } from "../bulk/deals-rules.ts";
import { addressRejection, hashEmail } from "./address.ts";
import {
	exclusionReason,
	mailDomainRejection,
	type PageReader,
	recheckSource,
	sourceUrlRejection,
} from "./checks.ts";
import type { OutreachRuntimeConfig } from "./config.ts";
import { pageText } from "./contact-page.ts";
import {
	categoryUrlFor,
	listingUrlFor,
	type OutreachDirectory,
} from "./directory.ts";
import type { MxResolver } from "./mx.ts";
import { regionForCountry } from "./send-window.ts";
import type { OutreachStore } from "./store.ts";
import { renderFirst, renderFollowUp } from "./templates.ts";
import type { OutreachState, OutreachTargetData } from "./types.ts";

const FIRST_NAME_RE = /^[A-Z][A-Za-z'-]{0,30}$/;

export interface VetDeps {
	config: OutreachRuntimeConfig;
	directory: OutreachDirectory;
	mx?: MxResolver;
	now: Date;
	pages: PageReader;
	state: OutreachState;
	store: OutreachStore;
}

export type VetResult =
	| {
			data: OutreachTargetData;
			ok: true;
			preview: { body: string; subject: string };
	  }
	| { ok: false; reason: string };

function hostDomain(url: string | null): string | null {
	if (!url) {
		return null;
	}
	try {
		return registrableDomain(new URL(url).hostname.toLowerCase());
	} catch {
		return null;
	}
}

/** The P1 and P2 facts from our own directory, or why they fail. */
async function directoryFacts(
	deps: VetDeps,
	draft: OutreachTargetData
): Promise<{ facts: Partial<OutreachTargetData> } | { reason: string }> {
	const site = deps.config.publicSiteUrl;
	if (draft.segment === "P1") {
		const entry = draft.listingUrl
			? await deps.directory.entryByListingUrl(draft.listingUrl)
			: null;
		if (!entry?.published) {
			return { reason: "P1 listing not found or not published" };
		}
		if (entry.claimed) {
			return { reason: "P1 listing is already claimed" };
		}
		if (hostDomain(entry.homepageUrl) !== draft.domain) {
			return { reason: "the listing's website is not the address's domain" };
		}
		return {
			facts: {
				entryId: entry.id,
				listingUrl: listingUrlFor(entry, site),
				category: entry.categoryName,
				categoryUrl: entry.categorySlug
					? categoryUrlFor(entry.categorySlug, site, entry.kind)
					: null,
				views30d: await deps.directory.views30d(entry.id, deps.now),
			},
		};
	}
	if (draft.segment === "P2") {
		if (
			await deps.directory.isListed({
				domain: draft.domain,
				name: draft.project,
			})
		) {
			return { reason: "P2 project is already listed" };
		}
		const category = draft.category
			? deps.directory.category(draft.category)
			: null;
		if (!category) {
			return { reason: "P2 category is not one of our categories" };
		}
		return {
			facts: {
				entryId: null,
				listingUrl: null,
				category: category.name,
				categoryUrl: categoryUrlFor(category.slug, site),
				views30d: null,
			},
		};
	}
	return {
		reason: `segment ${draft.segment} cannot be queued yet (P1 and P2 only)`,
	};
}

function greetingReason(
	draft: OutreachTargetData,
	page: string
): string | null {
	if (draft.greeting === `${draft.project} team`) {
		return null;
	}
	if (!FIRST_NAME_RE.test(draft.greeting)) {
		return 'greeting must be one first name or "{project} team"';
	}
	return page.includes(draft.greeting)
		? null
		: "greeting names a person the contact page does not name";
}

/** Vets a draft target. The returned data has our own facts filled in. */
export async function vetTarget(
	deps: VetDeps,
	draft: OutreachTargetData
): Promise<VetResult> {
	const sourceProblem = sourceUrlRejection(draft.emailSourceUrl, draft.domain);
	if (sourceProblem) {
		return { ok: false, reason: sourceProblem };
	}
	const excluded = await exclusionReason(deps.store, deps.state, {
		domain: draft.domain,
		email: draft.email,
		emailHash: hashEmail(draft.email),
		firstEmail: true,
		now: deps.now,
	});
	if (excluded) {
		return { ok: false, reason: excluded };
	}
	if (await deps.store.domainQueued(draft.domain)) {
		return {
			ok: false,
			reason: "another address at this domain is already queued",
		};
	}
	const source = await recheckSource(deps.pages, {
		email: draft.email,
		sourceText: draft.emailSourceText,
		sourceUrl: draft.emailSourceUrl,
	});
	if (!source.ok) {
		return { ok: false, reason: source.reason };
	}
	if (!source.found.purpose) {
		return { ok: false, reason: "the page gives the address no clear label" };
	}
	if (source.found.purpose !== draft.contactPurpose) {
		return {
			ok: false,
			reason: `the page labels the address ${source.found.purpose}, not ${draft.contactPurpose}`,
		};
	}
	const addressProblem = addressRejection({
		country: draft.country,
		email: draft.email,
		personInvited: source.found.personInvited,
		site: draft.domain,
	});
	if (addressProblem) {
		return { ok: false, reason: `address rule: ${addressProblem}` };
	}
	const greetingProblem = greetingReason(draft, pageText(source.html));
	if (greetingProblem) {
		return { ok: false, reason: greetingProblem };
	}
	const mailProblem = await mailDomainRejection(draft.email, deps.mx);
	if (mailProblem) {
		return { ok: false, reason: mailProblem };
	}
	const facts = await directoryFacts(deps, draft);
	if ("reason" in facts) {
		return { ok: false, reason: facts.reason };
	}
	const data: OutreachTargetData = {
		...draft,
		...facts.facts,
		region: regionForCountry(draft.country),
		emailReadAt: deps.now,
	};
	const context = { siteUrl: deps.config.publicSiteUrl };
	const first = renderFirst(data, context);
	if (!first.ok) {
		return { ok: false, reason: `first email: ${first.reason}` };
	}
	const followUp = renderFollowUp(data, context);
	if (!followUp.ok) {
		return { ok: false, reason: `follow-up: ${followUp.reason}` };
	}
	return {
		ok: true,
		data,
		preview: { subject: first.subject, body: first.body },
	};
}
