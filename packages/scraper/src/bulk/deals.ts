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
import type {
	CreateDealInput,
	CreateDealOptions,
	CreateDealResult,
} from "@updatenight/db";
import type { DealAnswer, DealsAiRequest } from "./deals-ai.ts";
import {
	type ContactMerchant,
	discoverContactLinks,
	emailRejection,
	extractEmails,
	type FoundEmail,
	pickBusinessEmail,
} from "./deals-contact-rules.ts";
import type { PoliteFetcher } from "./deals-fetch.ts";
import {
	blogDealPosts,
	type DealCampaign,
	type DealDetection,
	detectDeal,
	discoverDealLinks,
	registrableDomain,
	ruleHeadline,
	tagDealCountries,
} from "./deals-rules.ts";
import { htmlToText } from "./page-text.ts";
import { runPool } from "./run-pool.ts";

export const DEALS_CONCURRENCY = 4;
const PAGE_TEXT_CHARS = 20_000;
const MAX_HEADLINE_CHARS = 160;
const MAX_DISCOUNT = 99;
const MIN_CODE_LENGTH = 3;
const MAX_CODE_LENGTH = 24;
const MAX_ERROR_CHARS = 300;
const ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CODE_RE = /^[A-Za-z0-9_-]+$/;
const COUNTRY_RE = /^[A-Z]{2}$/;
// En and em dash, by code so the source holds no dash character.
const DASHES = [String.fromCharCode(0x20_13), String.fromCharCode(0x20_14)];
const GITHUB_OWNER_RE = /^\/([A-Za-z0-9-]+)(?:\/|$)/;
const LAST_SECOND = 59;
const LAST_HOUR = 23;

/** Hosts of platforms and free hosting, not a merchant's own site. */
const PLATFORM_SITES = new Set([
	"apple.com",
	"bitbucket.org",
	"crates.io",
	"dev.to",
	"discord.com",
	"discord.gg",
	"firebaseapp.com",
	"fly.dev",
	"github.com",
	"github.io",
	"gitbook.io",
	"gitlab.com",
	"glitch.me",
	"google.com",
	"herokuapp.com",
	"hf.space",
	"huggingface.co",
	"linkedin.com",
	"medium.com",
	"netlify.app",
	"notion.site",
	"npmjs.com",
	"onrender.com",
	"pages.dev",
	"producthunt.com",
	"pypi.org",
	"railway.app",
	"readthedocs.io",
	"reddit.com",
	"replit.app",
	"streamlit.app",
	"substack.com",
	"t.me",
	"twitter.com",
	"vercel.app",
	"visualstudio.com",
	"web.app",
	"x.com",
	"youtube.com",
]);

/** Paid tools first: free and open source tools rarely run a sale. */
const PRICING_ORDER = ["paid", "freemium", "unknown", "free", "open-source"];

export interface MerchantEntryRow {
	_id: unknown;
	brandId?: unknown;
	categories?: string[];
	homepageUrl?: string;
	name: string;
	pricing?: string;
	repoUrl?: string;
	viewCount?: number;
}

export interface MerchantBrandRow {
	_id: unknown;
	name: string;
	website?: string;
}

export interface DealMerchant {
	category?: string;
	entryId?: string;
	/** The merchant's home page, https://host/, also its merchantUrl. */
	homeUrl: string;
	host: string;
	name: string;
	repoUrl?: string;
}

export interface StoredCampaign {
	_id: unknown;
	endsAt: Date;
	kinds?: string[];
	name: string;
	slug: string;
	startsAt: Date;
	status?: string;
}

export interface ScrapedContact {
	email: string;
	emailSource: string;
	merchantName: string;
	merchantUrl: string;
}

/** The database reads and writes of the deals stages. */
export interface DealsStore {
	/** Merchant URLs that already have a contact. */
	contactMerchantUrls: () => Promise<Set<string>>;
	dealExists: (campaignId: string, dealUrl: string) => Promise<boolean>;
	findCampaign: (slug: string) => Promise<StoredCampaign | null>;
	/** Inserts a contact unless the merchant has one; true when inserted. */
	insertContact: (contact: ScrapedContact) => Promise<boolean>;
	merchantRows: () => Promise<{
		brands: MerchantBrandRow[];
		entries: MerchantEntryRow[];
	}>;
}

export interface DealsStageDeps {
	/** The AI step, unset with --no-ai or without a Claude login. */
	aiExtract?: (request: DealsAiRequest) => Promise<DealAnswer>;
	connect: () => Promise<unknown>;
	createDeal: (
		input: CreateDealInput,
		options: CreateDealOptions
	) => Promise<CreateDealResult>;
	fetcher: PoliteFetcher;
	/** A GitHub token for the organisation lookup, when one is set. */
	githubToken?: string;
	/**
	 * For a Claude subscription limit error: the stage error to stop with
	 * (StageLimitError). Undefined for every other error.
	 */
	limitError: (error: unknown) => Error | undefined;
	log: (line: string) => void;
	now: () => Date;
	store: DealsStore;
}

export interface DealsOptions {
	campaign: string;
	concurrency?: number;
	dryRun?: boolean;
	limit?: number;
}

function errorText(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return message.slice(0, MAX_ERROR_CHARS);
}

/** https://host/ of a merchant link, or undefined for platforms. */
export function merchantHome(value: string | undefined): string | undefined {
	if (!value) {
		return;
	}
	let url: URL;
	try {
		url = new URL(value.trim());
	} catch {
		return;
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") {
		return;
	}
	const host = url.hostname.toLowerCase();
	if (!host.includes(".") || PLATFORM_SITES.has(registrableDomain(host))) {
		return;
	}
	return `https://${host}/`;
}

function pricingRank(pricing: string | undefined): number {
	const index = PRICING_ORDER.indexOf(pricing ?? "unknown");
	return index === -1 ? PRICING_ORDER.length : index;
}

/**
 * The merchants to scan: one per site. An entry's brand website wins over
 * its home page; paid tools first, then by views; brands with a website
 * and no published entry last.
 */
export function buildMerchants(
	entries: readonly MerchantEntryRow[],
	brands: readonly MerchantBrandRow[]
): DealMerchant[] {
	const brandById = new Map(brands.map((brand) => [String(brand._id), brand]));
	const sorted = [...entries].sort(
		(a, b) =>
			pricingRank(a.pricing) - pricingRank(b.pricing) ||
			(b.viewCount ?? 0) - (a.viewCount ?? 0)
	);
	const merchants = new Map<string, DealMerchant>();
	const add = (merchant: Omit<DealMerchant, "host">) => {
		const host = new URL(merchant.homeUrl).hostname;
		const site = registrableDomain(host);
		if (!merchants.has(site)) {
			merchants.set(site, { ...merchant, host });
		}
	};
	for (const entry of sorted) {
		const brand = entry.brandId
			? brandById.get(String(entry.brandId))
			: undefined;
		const brandHome = merchantHome(brand?.website);
		const homeUrl = brandHome ?? merchantHome(entry.homepageUrl);
		if (homeUrl) {
			add({
				category: entry.categories?.[0],
				entryId: String(entry._id),
				homeUrl,
				name: brandHome && brand ? brand.name : entry.name,
				repoUrl: entry.repoUrl,
			});
		}
	}
	for (const brand of brands) {
		const homeUrl = merchantHome(brand.website);
		if (homeUrl) {
			add({ homeUrl, name: brand.name });
		}
	}
	return [...merchants.values()];
}

interface ScannedPage {
	detection: DealDetection;
	kind: "blog" | "deals" | "home" | "pricing";
	text: string;
	url: string;
}

interface MerchantScan {
	/** The page customers claim the deal on: deals page, else pricing. */
	claimUrl?: string;
	errors: string[];
	pages: ScannedPage[];
}

const PAGE_PRIORITY: Record<ScannedPage["kind"], number> = {
	deals: 0,
	pricing: 1,
	blog: 2,
	home: 3,
};

async function readPage(
	fetcher: PoliteFetcher,
	url: string,
	kind: ScannedPage["kind"],
	campaign: DealCampaign,
	scan: MerchantScan
): Promise<{ html: string; page: ScannedPage } | undefined> {
	try {
		const fetched = await fetcher.fetchPage(url);
		const text = htmlToText(fetched.html, PAGE_TEXT_CHARS);
		const page: ScannedPage = {
			detection: detectDeal(text, campaign),
			kind,
			text,
			url: fetched.url,
		};
		scan.pages.push(page);
		return { html: fetched.html, page };
	} catch (error) {
		scan.errors.push(`${url}: ${errorText(error)}`);
		return;
	}
}

/** Reads the home, deals, pricing and blog pages of one merchant. */
export async function scanMerchant(
	fetcher: PoliteFetcher,
	merchant: DealMerchant,
	campaign: DealCampaign
): Promise<MerchantScan> {
	const scan: MerchantScan = { errors: [], pages: [] };
	const home = await readPage(
		fetcher,
		merchant.homeUrl,
		"home",
		campaign,
		scan
	);
	if (!home) {
		return scan;
	}
	const links = discoverDealLinks(home.html, home.page.url);
	if (links.deals) {
		const deals = await readPage(fetcher, links.deals, "deals", campaign, scan);
		scan.claimUrl = deals?.page.url;
	}
	const pricingUrl = links.pricing ?? new URL("/pricing", home.page.url).href;
	const pricing = await readPage(
		fetcher,
		pricingUrl,
		"pricing",
		campaign,
		scan
	);
	scan.claimUrl ??= pricing?.page.url;
	if (links.blog) {
		const blog = await readPage(fetcher, links.blog, "blog", campaign, scan);
		for (const post of blog ? blogDealPosts(blog.html, blog.page.url) : []) {
			await readPage(fetcher, post, "blog", campaign, scan);
		}
	}
	return scan;
}

function pageScore(page: ScannedPage): number {
	const { detection } = page;
	return (
		(detection.code ? 2 : 0) +
		(detection.discountPercent === undefined ? 0 : 1) +
		(detection.endsAt ? 1 : 0)
	);
}

/** The page with the strongest deal signals; deals and pricing pages first. */
export function bestDealPage(
	pages: readonly ScannedPage[]
): ScannedPage | undefined {
	return pages
		.filter((page) => page.detection.status === "deal")
		.sort(
			(a, b) =>
				pageScore(b) - pageScore(a) ||
				PAGE_PRIORITY[a.kind] - PAGE_PRIORITY[b.kind]
		)[0];
}

function endOfIsoDay(value: string | null): Date | undefined {
	const match = ISO_DAY_RE.exec(value ?? "");
	if (!match) {
		return;
	}
	const month = Number(match[2]) - 1;
	const date = new Date(
		Date.UTC(
			Number(match[1]),
			month,
			Number(match[3]),
			LAST_HOUR,
			LAST_SECOND,
			LAST_SECOND
		)
	);
	return date.getUTCMonth() === month ? date : undefined;
}

function percentOnPage(value: number | null, text: string): number | undefined {
	if (value === null || !Number.isInteger(value)) {
		return;
	}
	if (value <= 0 || value > MAX_DISCOUNT) {
		return;
	}
	const pattern = new RegExp(`\\b${value}\\s?(?:%|percent)`, "i");
	return pattern.test(text) ? value : undefined;
}

function codeOnPage(value: string | null, text: string): string | undefined {
	const code = value?.trim() ?? "";
	const valid =
		code.length >= MIN_CODE_LENGTH &&
		code.length <= MAX_CODE_LENGTH &&
		CODE_RE.test(code);
	return valid && text.includes(code) ? code : undefined;
}

/** Long dashes in a headline become commas (house style: no em dashes). */
export function withoutDashes(text: string): string {
	let result = text;
	for (const dash of DASHES) {
		result = result
			.split(dash)
			.map((part) => part.trim())
			.join(", ");
	}
	return result;
}

export interface DealFields {
	code?: string;
	currencyCountry?: string;
	discountPercent?: number;
	endsAt?: Date;
	headline: string;
	validIn: string[];
}

/**
 * The deal fields from the rules, refined by the AI answer. The answer is
 * trusted only where the page backs it: the code must be on the page as
 * written, the percent must be on the page. A "no deal" answer drops it.
 */
export function mergeAiAnswer(
	merchantName: string,
	page: { detection: DealDetection; text: string },
	answer: DealAnswer | undefined
): DealFields | undefined {
	const { detection, text } = page;
	const rules: DealFields = {
		code: detection.code,
		currencyCountry: detection.currencyCountry,
		discountPercent: detection.discountPercent,
		endsAt: detection.endsAt,
		headline: ruleHeadline(merchantName, detection),
		validIn: detection.validIn,
	};
	if (!answer) {
		return rules;
	}
	if (!answer.isDeal) {
		return;
	}
	const countries = answer.countries
		.map((code) => code.trim().toUpperCase())
		.filter((code) => COUNTRY_RE.test(code));
	const headline = withoutDashes(answer.headline)
		.trim()
		.slice(0, MAX_HEADLINE_CHARS);
	return {
		code: codeOnPage(answer.code, text) ?? rules.code,
		currencyCountry: rules.currencyCountry,
		discountPercent:
			percentOnPage(answer.discountPercent, text) ?? rules.discountPercent,
		endsAt: endOfIsoDay(answer.endsAt) ?? rules.endsAt,
		headline: headline || rules.headline,
		validIn: countries.length > 0 ? countries : rules.validIn,
	};
}

/**
 * The createDeal input of a scraped deal. No status and no paid position:
 * createDeal keeps every scraped deal a draft.
 */
export function scrapedDealInput(
	merchant: DealMerchant,
	campaign: StoredCampaign,
	fields: DealFields,
	where: { claimUrl?: string; sourcePageUrl: string }
): CreateDealInput {
	const endsAt =
		fields.endsAt && fields.endsAt.getTime() > campaign.startsAt.getTime()
			? fields.endsAt
			: campaign.endsAt;
	return {
		campaignId: String(campaign._id),
		entryId: merchant.entryId,
		merchantName: merchant.name,
		merchantUrl: merchant.homeUrl,
		kind: "software",
		category: merchant.category,
		countries: tagDealCountries({
			currencyCountry: fields.currencyCountry,
			hostname: merchant.host,
			validIn: fields.validIn,
		}),
		headline: fields.headline,
		discountPercent: fields.discountPercent,
		code: fields.code,
		dealUrl: where.claimUrl ?? where.sourcePageUrl,
		sourcePageUrl: where.sourcePageUrl,
		startsAt: campaign.startsAt,
		endsAt,
	};
}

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
		deps.log(`deals: AI step failed, rules only: ${errorText(error)}`);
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
		return `not stored: ${errorText(error)}`;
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
			deps.log(`deals: ${merchant.host} failed: ${errorText(error)}`);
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
		deps.log(`deal-contacts: ${merchant.host} ${errorText(error)}`);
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
			deps.log(`deal-contacts: ${merchant.host} ${errorText(error)}`);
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
