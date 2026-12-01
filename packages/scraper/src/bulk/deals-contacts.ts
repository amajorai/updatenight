import { errorText } from "../error-text.ts";
import {
	type ContactMerchant,
	discoverContactLinks,
	emailRejection,
	extractEmails,
	type FoundEmail,
	pickBusinessEmail,
} from "./deals-contact-rules.ts";
import {
	buildMerchants,
	DEALS_CONCURRENCY,
	type DealMerchant,
	type DealsStageDeps,
	MAX_DEAL_ERROR_CHARS,
	type ScrapedContact,
} from "./deals-merchants.ts";
import { runPool } from "./run-pool.ts";

const GITHUB_OWNER_RE = /^\/([A-Za-z0-9-]+)(?:\/|$)/;

/** The GitHub organisation of a repository link, if it is one. */
export function githubOwner(repoUrl: string | undefined): string | undefined {
	if (!repoUrl) {
		return;
	}
	try {
		const url = new URL(repoUrl);
		if (url.hostname !== "github.com") {
			return;
		}
		return GITHUB_OWNER_RE.exec(url.pathname)?.[1];
	} catch {
		return;
	}
}

async function githubOrgEmail(
	deps: DealsStageDeps,
	owner: string
): Promise<FoundEmail | undefined> {
	try {
		const org = (await deps.fetcher.fetchJson(
			`https://api.github.com/orgs/${owner}`,
			deps.githubToken
				? { authorization: `Bearer ${deps.githubToken}` }
				: undefined
		)) as { email?: unknown } | null;
		const email = typeof org?.email === "string" ? org.email : "";
		return email ? { email, source: `https://github.com/${owner}` } : undefined;
	} catch {
		return;
	}
}

/** Public addresses on the home page and its contact and about pages. */
async function siteEmails(
	deps: DealsStageDeps,
	merchant: DealMerchant
): Promise<{ errors: number; found: FoundEmail[] }> {
	const found: FoundEmail[] = [];
	let errors = 0;
	let home: { html: string; url: string };
	try {
		home = await deps.fetcher.fetchPage(merchant.homeUrl);
	} catch (error) {
		deps.log(
			`deal-contacts: ${merchant.host} ${errorText(error, MAX_DEAL_ERROR_CHARS)}`
		);
		return { errors: 1, found };
	}
	for (const email of extractEmails(home.html)) {
		found.push({ email, source: home.url });
	}
	for (const url of discoverContactLinks(home.html, home.url)) {
		try {
			const page = await deps.fetcher.fetchPage(url);
			for (const email of extractEmails(page.html)) {
				found.push({ email, source: page.url });
			}
		} catch (error) {
			errors++;
			deps.log(
				`deal-contacts: ${merchant.host} ${errorText(error, MAX_DEAL_ERROR_CHARS)}`
			);
		}
	}
	return { errors, found };
}

/** The contact to store for a merchant, or undefined when none passes. */
export async function findMerchantContact(
	deps: DealsStageDeps,
	merchant: DealMerchant
): Promise<{ contact?: ScrapedContact; errors: number }> {
	const target: ContactMerchant = { host: merchant.host, name: merchant.name };
	const { errors, found } = await siteEmails(deps, merchant);
	let best = pickBusinessEmail(found, target);
	const owner = githubOwner(merchant.repoUrl);
	if (!best && owner) {
		const org = await githubOrgEmail(deps, owner);
		if (org && emailRejection(org.email, target) === undefined) {
			best = { email: org.email.trim().toLowerCase(), source: org.source };
		}
	}
	if (!best) {
		return { errors };
	}
	return {
		contact: {
			email: best.email,
			emailSource: best.source,
			merchantName: merchant.name,
			merchantUrl: merchant.homeUrl,
		},
		errors,
	};
}

export interface DealContactsOptions {
	concurrency?: number;
	dryRun?: boolean;
	limit?: number;
}

/**
 * Stage `deal-contacts`: finds the public business address of merchants
 * that have no contact yet. A contact is only inserted, never changed, so
 * optedOut and bounced stay as they are; it carries no consent.
 */
export async function runDealContacts(
	deps: DealsStageDeps,
	options: DealContactsOptions = {}
): Promise<Record<string, number>> {
	await deps.connect();
	const started = Date.now();
	const rows = await deps.store.merchantRows();
	const known = await deps.store.contactMerchantUrls();
	const merchants = buildMerchants(rows.entries, rows.brands)
		.filter((merchant) => !known.has(merchant.homeUrl))
		.slice(0, options.limit);
	const stats = {
		merchants: merchants.length,
		found: 0,
		inserted: 0,
		none: 0,
		merchantsWithErrors: 0,
		requests: 0,
		robotsBlocked: 0,
		seconds: 0,
	};
	deps.log(
		`deal-contacts: ${merchants.length} merchants without a contact${options.dryRun ? " (dry run)" : ""}`
	);
	await runPool(
		merchants,
		options.concurrency ?? DEALS_CONCURRENCY,
		async (merchant) => {
			const { contact, errors } = await findMerchantContact(deps, merchant);
			if (errors > 0) {
				stats.merchantsWithErrors++;
			}
			if (!contact) {
				stats.none++;
				return;
			}
			stats.found++;
			const inserted =
				!options.dryRun && (await deps.store.insertContact(contact));
			if (inserted) {
				stats.inserted++;
			}
			deps.log(
				`deal-contacts: ${merchant.host} ${contact.email} from ${contact.emailSource}${options.dryRun ? " (dry run)" : ""}`
			);
		},
		() => false
	);
	stats.requests = deps.fetcher.stats.requests;
	stats.robotsBlocked = deps.fetcher.stats.robotsBlocked;
	stats.seconds = (Date.now() - started) / 1000;
	return stats;
}

/**
 * The MerchantContact write of a scraped address: insert only. No consent
 * fields, no optedOut or bounced: a new contact gets the schema defaults
 * and an existing one is left exactly as it is.
 */
export function contactInsert(contact: ScrapedContact) {
	return {
		filter: { merchantUrl: contact.merchantUrl },
		update: {
			$setOnInsert: {
				email: contact.email,
				emailSource: contact.emailSource,
				merchantName: contact.merchantName,
				merchantUrl: contact.merchantUrl,
			},
		},
		options: { upsert: true },
	};
}
