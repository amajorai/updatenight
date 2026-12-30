import type {
	CreateDealInput,
	CreateDealOptions,
	CreateDealResult,
} from "@updatenight/db";
import { categorySlug, normalizeCategory } from "@updatenight/types/taxonomy";
import type { DealAnswer, DealsAiRequest } from "./deals-ai.ts";
import type { PoliteFetcher } from "./deals-fetch.ts";
import { registrableDomain } from "./deals-rules.ts";

export const DEALS_CONCURRENCY = 4;
/** Longest error text a deals log line or scan error keeps. */
export const MAX_DEAL_ERROR_CHARS = 300;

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

/** The slug of the entry's first category; an unknown one stays as it is. */
function merchantCategory(category: string | undefined): string | undefined {
	const name = category ? normalizeCategory(category) : null;
	return name ? categorySlug(name) : category;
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
				category: merchantCategory(entry.categories?.[0]),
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
