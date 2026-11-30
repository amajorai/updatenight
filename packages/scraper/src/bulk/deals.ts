/**
 * Bulk stages for deals:
 *
 * - `deals --campaign <slug>`: for each catalog publisher (a brand with a
 *   website, or an entry's home page), read the home page, its pricing,
 *   deals and blog pages, and look for an active deal for the campaign.
 *   Rules first; the AI step only for pages the rules call a deal. Every
 *   deal is stored through createDeal with source "scraped", so it is
 *   always a draft, one per link and campaign. Nothing is ever published.
 * - `deal-contacts`: the public business address of each merchant from its
 *   own contact, about or home page (or its public GitHub organisation),
 *   stored as a MerchantContact without consent. Nothing is ever sent.
 *
 * Every fetch is the polite guarded fetch of deals-fetch.ts.
 */
import type { CreateDealInput } from "@updatenight/db";
import { errorText } from "../error-text.ts";
import type { DealAnswer, DealsAiRequest } from "./deals-ai.ts";
import {
	buildMerchants,
	DEALS_CONCURRENCY,
	type DealMerchant,
	type DealsOptions,
	type DealsStageDeps,
	type DealsStore,
	MAX_DEAL_ERROR_CHARS,
	type StoredCampaign,
} from "./deals-merchants.ts";
import type { DealCampaign } from "./deals-rules.ts";
import {
	bestDealPage,
	type MerchantScan,
	mergeAiAnswer,
	scanMerchant,
	scrapedDealInput,
} from "./deals-scan.ts";
import { runPool } from "./run-pool.ts";

export {
	contactInsert,
	type DealContactsOptions,
	findMerchantContact,
	githubOwner,
	runDealContacts,
} from "./deals-contacts.ts";
export {
	buildMerchants,
	DEALS_CONCURRENCY,
	type DealMerchant,
	type DealsOptions,
	type DealsStageDeps,
	type DealsStore,
	type MerchantBrandRow,
	type MerchantEntryRow,
	merchantHome,
	type ScrapedContact,
	type StoredCampaign,
} from "./deals-merchants.ts";
export {
	bestDealPage,
	type DealFields,
	mergeAiAnswer,
	scanMerchant,
	scrapedDealInput,
	withoutDashes,
} from "./deals-scan.ts";

export interface DealsResult {
	aiCalls: number;
	aiRejected: number;
	created: number;
	dealsFound: number;
	endedBefore: number;
	errors: number;
	existing: number;
	invalid: number;
	merchants: number;
	merchantsWithErrors: number;
	otherCampaign: number;
	pagesRead: number;
	rejectedBefore: number;
	requests: number;
	robotsBlocked: number;
	seconds: number;
	[key: string]: number;
}

function toDealCampaign(campaign: StoredCampaign): DealCampaign {
	return {
		endsAt: new Date(campaign.endsAt),
		name: campaign.name,
		slug: campaign.slug,
		startsAt: new Date(campaign.startsAt),
	};
}

async function campaignFor(
	store: DealsStore,
	slug: string
): Promise<StoredCampaign> {
	const campaign = await store.findCampaign(slug);
	if (!campaign) {
		throw new Error(`No campaign with slug ${slug}`);
	}
	if (campaign.status === "closed") {
		throw new Error(`Campaign ${slug} is closed`);
	}
	if (campaign.kinds?.length && !campaign.kinds.includes("software")) {
		throw new Error(`Campaign ${slug} takes no software deals`);
	}
	return campaign;
}

function countScan(stats: DealsResult, scan: MerchantScan): void {
	stats.pagesRead += scan.pages.length;
	if (scan.errors.length > 0) {
		stats.merchantsWithErrors++;
	}
	for (const page of scan.pages) {
		if (page.detection.status === "ended") {
			stats.endedBefore++;
		} else if (page.detection.status === "other-campaign") {
			stats.otherCampaign++;
		}
	}
}

async function askAi(
	deps: DealsStageDeps,
	stats: DealsResult,
	request: DealsAiRequest
): Promise<DealAnswer | undefined> {
	if (!deps.aiExtract) {
		return;
	}
	stats.aiCalls++;
	try {
		return await deps.aiExtract(request);
	} catch (error) {
		if (deps.limitError(error)) {
			throw error;
		}
		deps.log(
			`deals: AI step failed, rules only: ${errorText(error, MAX_DEAL_ERROR_CHARS)}`
		);
		return;
	}
}

async function saveDeal(
	deps: DealsStageDeps,
	stats: DealsResult,
	input: CreateDealInput,
	dryRun: boolean
): Promise<string> {
	if (dryRun) {
		const exists = await deps.store.dealExists(input.campaignId, input.dealUrl);
		stats[exists ? "existing" : "created"]++;
		return exists ? "exists (dry run)" : "new (dry run)";
	}
	try {
		const result = await deps.createDeal(input, {
			now: deps.now(),
			source: "scraped",
		});
		if (result.created) {
			stats.created++;
			return `draft ${result.id}`;
		}
		stats.existing++;
		if (result.rejected) {
			stats.rejectedBefore++;
		}
		return `already there (${result.status}${result.rejected ? ", rejected" : ""})`;
	} catch (error) {
		stats.invalid++;
		return `not stored: ${errorText(error, MAX_DEAL_ERROR_CHARS)}`;
	}
}

function describeDeal(input: CreateDealInput, outcome: string): string {
	const ends =
		input.endsAt instanceof Date
			? input.endsAt.toISOString().slice(0, 10)
			: String(input.endsAt);
	const code = input.code ? ` code ${input.code}` : "";
	return `deals: ${input.merchantName} "${input.headline}"${code} [${input.countries.join(",")}] ends ${ends} found on ${input.sourcePageUrl} -> ${outcome}`;
}

async function dealForMerchant(
	deps: DealsStageDeps,
	stats: DealsResult,
	merchant: DealMerchant,
	campaign: StoredCampaign,
	dryRun: boolean
): Promise<void> {
	const dealCampaign = toDealCampaign(campaign);
	const scan = await scanMerchant(deps.fetcher, merchant, dealCampaign);
	countScan(stats, scan);
	for (const error of scan.errors) {
		deps.log(`deals: ${merchant.host} ${error}`);
	}
	const page = bestDealPage(scan.pages);
	if (!page) {
		return;
	}
	const answer = await askAi(deps, stats, {
		campaign: dealCampaign,
		evidence: page.detection.evidence,
		merchantName: merchant.name,
		pageText: page.text,
		pageUrl: page.url,
	});
	const fields = mergeAiAnswer(merchant.name, page, answer);
	if (!fields) {
		stats.aiRejected++;
		deps.log(`deals: ${merchant.host} AI found no deal on ${page.url}`);
		return;
	}
	if (
		fields.endsAt &&
		fields.endsAt.getTime() < dealCampaign.startsAt.getTime()
	) {
		stats.endedBefore++;
		return;
	}
	stats.dealsFound++;
	const input = scrapedDealInput(merchant, campaign, fields, {
		claimUrl: scan.claimUrl,
		sourcePageUrl: page.url,
	});
	deps.log(describeDeal(input, await saveDeal(deps, stats, input, dryRun)));
}

/**
 * Stage `deals`: scans up to `limit` merchants for a deal of the campaign
 * and stores each as a scraped draft. `--dry-run` scans and logs without
 * writing. Running it again adds no second deal for the same link.
 */
export async function runDeals(
	deps: DealsStageDeps,
	options: DealsOptions
): Promise<DealsResult> {
	await deps.connect();
	const started = Date.now();
	const campaign = await campaignFor(deps.store, options.campaign);
	const rows = await deps.store.merchantRows();
	const merchants = buildMerchants(rows.entries, rows.brands).slice(
		0,
		options.limit
	);
	const stats: DealsResult = {
		merchants: merchants.length,
		pagesRead: 0,
		requests: 0,
		robotsBlocked: 0,
		merchantsWithErrors: 0,
		dealsFound: 0,
		created: 0,
		existing: 0,
		rejectedBefore: 0,
		invalid: 0,
		aiCalls: 0,
		aiRejected: 0,
		endedBefore: 0,
		otherCampaign: 0,
		errors: 0,
		seconds: 0,
	};
	deps.log(
		`deals: ${merchants.length} merchants for ${campaign.slug}${options.dryRun ? " (dry run)" : ""}${deps.aiExtract ? "" : " (rules only, no AI step)"}`
	);
	const scanOne = async (merchant: DealMerchant) => {
		try {
			await dealForMerchant(
				deps,
				stats,
				merchant,
				campaign,
				options.dryRun ?? false
			);
		} catch (error) {
			if (deps.limitError(error)) {
				throw error;
			}
			stats.errors++;
			deps.log(
				`deals: ${merchant.host} failed: ${errorText(error, MAX_DEAL_ERROR_CHARS)}`
			);
		}
	};
	try {
		await runPool(
			merchants,
			options.concurrency ?? DEALS_CONCURRENCY,
			scanOne,
			(error) => deps.limitError(error) !== undefined
		);
	} catch (error) {
		throw deps.limitError(error) ?? error;
	}
	stats.requests = deps.fetcher.stats.requests;
	stats.robotsBlocked = deps.fetcher.stats.robotsBlocked;
	stats.seconds = (Date.now() - started) / 1000;
	return stats;
}
