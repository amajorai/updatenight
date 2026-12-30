import { dealsCheckoutEnabled } from "@updatenight/config/deals";
import { WORLDWIDE } from "@updatenight/types/deals";
import { EmptyState } from "@updatenight/ui/components/empty";
import { CalendarClock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CampaignHero } from "@/src/components/deals/campaign-hero";
import { CountryPicker } from "@/src/components/deals/country-picker";
import { DealCard } from "@/src/components/deals/deal-card";
import { DealFilters } from "@/src/components/deals/deal-filters";
import { DealShare } from "@/src/components/deals/deal-share";
import {
	DealsCalendar,
	ListDealAction,
	UpcomingNote,
} from "@/src/components/deals/deals-calendar";
import { DealsLoadMore } from "@/src/components/deals/deals-load-more";
import { DealsPricing } from "@/src/components/deals/deals-pricing";
import { HeroSlots } from "@/src/components/deals/hero-slots";
import { formatPrice } from "@/src/components/deals/prices";
import { ErrorState } from "@/src/components/error-state";
import { JsonLd } from "@/src/components/json-ld";
import { ListingError } from "@/src/components/listing-error";
import { PageHeader } from "@/src/components/page-header";
import { PAGE_FRAME, PAGE_TOP, PageShell } from "@/src/components/page-shell";
import { type CalendarSeason, submitHref } from "@/src/lib/deal-proposal";
import {
	type CampaignView,
	canonicalDealsPath,
	countryName,
	type DealView,
	dealPath,
	dealsHref,
	dealsJsonLd,
	dealsPageText,
	effectiveCountry,
	type DealFilters as Filters,
	HERO_SLOTS_PER_COUNTRY,
	isRepeatView,
	moreCountries,
	parseDealFilters,
	pickCampaign,
	splitHeroDeals,
} from "@/src/lib/deals";
import {
	fetchCampaigns,
	fetchDeals,
	fetchDealsCalendar,
} from "@/src/lib/deals-api";
import { absoluteUrl } from "@/src/lib/json-ld";

const DEFAULT_TAGLINE =
	"Software and shop deals, sorted by where you live. Codes, countries and end dates on every ticket.";

export type RawSearchParams = Record<string, string | string[] | undefined>;

export interface DealsRouteInput {
	/** The campaign slug of /deals/[campaign]; absent on /deals. */
	campaignSlug?: string;
	searchParams: RawSearchParams;
}

type Resolved =
	| { state: "error" }
	| { state: "none" }
	| { state: "missing" }
	| {
			campaign: CampaignView;
			campaigns: CampaignView[];
			country: string;
			/** The URL's filters; links keep these (campaign only when in the URL). */
			filters: Filters;
			state: "ok";
	  };

/** The campaign and filters a /deals URL shows. */
export async function resolveDealsRoute({
	campaignSlug,
	searchParams,
}: DealsRouteInput): Promise<Resolved> {
	const parsed = parseDealFilters(searchParams);
	const filters: Filters = campaignSlug
		? { ...parsed, campaign: campaignSlug }
		: parsed;
	const campaigns = await fetchCampaigns();
	if (!campaigns) {
		return { state: "error" };
	}
	const campaign = pickCampaign(campaigns, filters.campaign, new Date());
	if (filters.campaign && campaign?.slug !== filters.campaign) {
		return { state: "missing" };
	}
	if (!campaign) {
		return { state: "none" };
	}
	return {
		state: "ok",
		campaign,
		campaigns,
		filters,
		country: effectiveCountry(filters),
	};
}

/** Title, description, canonical URL and share cards of a /deals URL. */
export async function dealsRouteMetadata(
	input: DealsRouteInput
): Promise<Metadata> {
	const resolved = await resolveDealsRoute(input);
	if (resolved.state === "missing") {
		return { title: "Campaign not found", robots: { index: false } };
	}
	const filters: Filters = resolved.state === "ok" ? resolved.filters : {};
	const campaign = resolved.state === "ok" ? resolved.campaign : undefined;
	const { title, description } = dealsPageText(campaign, filters.country);
	const canonical = canonicalDealsPath(filters);
	return {
		title,
		description,
		alternates: { canonical },
		robots: isRepeatView(filters) ? { index: false, follow: true } : undefined,
		openGraph: {
			type: "website",
			url: canonical,
			title,
			description,
			images: [{ url: "/og", width: 1200, height: 630, alt: title }],
		},
		twitter: {
			card: "summary_large_image",
			title,
			description,
			images: ["/og"],
		},
	};
}

function NoDeals({
	campaign,
	country,
	filtered,
	now,
	season,
}: {
	campaign: CampaignView;
	country: string;
	filtered: boolean;
	now: number;
	season?: CalendarSeason;
}) {
	const place =
		country === WORLDWIDE ? "worldwide" : `for ${countryName(country)}`;
	return (
		<div className="rounded-2xl border border-dashed px-6 py-14 text-center">
			<p className="font-semibold text-[16px] text-foreground">
				No {campaign.name} deals {place} yet
			</p>
			<p className="mx-auto mt-1 max-w-md text-[14px] text-foreground/60">
				{filtered
					? "Try another category. "
					: "Deals show up here as merchants list them. "}
				Run a product or a shop that sells {place}?
			</p>
			<ListDealAction
				campaign={campaign}
				className="mt-4"
				label="List your deal, free"
				now={now}
				season={season}
			/>
		</div>
	);
}

function Sellers({
	campaign,
	country,
	heroLeft,
	now,
	season,
}: {
	campaign: CampaignView;
	country: string;
	heroLeft: number;
	now: number;
	season?: CalendarSeason;
}) {
	return (
		<section
			aria-labelledby="owners-title"
			className="mt-20 scroll-mt-24"
			id="owners"
		>
			<div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
				<div>
					<p className="mb-1 font-medium text-[12px] text-foreground/60 uppercase tracking-wider">
						For sellers
					</p>
					<h2
						className="font-semibold text-[26px] text-foreground leading-tight tracking-tight sm:text-[30px]"
						id="owners-title"
					>
						Running a {campaign.name} sale? List it here.
					</h2>
				</div>
				<ListDealAction
					campaign={campaign}
					label="List a deal, free"
					now={now}
					season={season}
				/>
			</div>
			{dealsCheckoutEnabled(process.env) && (
				<DealsPricing country={country} heroLeft={heroLeft} />
			)}
		</section>
	);
}

/**
 * The banner row under the poster takes the first three hero deals of the
 * first page; later pages have no banner row. Every deal, hero ones too,
 * also gets its ticket in the grid, so its code is always one tap away.
 */
function placeDeals(deals: readonly DealView[], firstPage: boolean) {
	const { hero, grid } = splitHeroDeals(deals);
	return {
		banners: firstPage ? hero.slice(0, HERO_SLOTS_PER_COUNTRY) : [],
		grid: [...hero, ...grid],
	};
}

/** /deals while no campaign is there: the coming sales and their dates. */
async function NoCampaign() {
	const seasons = await fetchDealsCalendar();
	if (!seasons) {
		return <ListingError title="Deals" />;
	}
	return (
		<PageShell>
			<PageHeader
				className="mb-8"
				face="sans"
				subtitle="No sale is running right now. These are the next ones, with the date each starts to take deals."
				title="Deals"
			/>
			{seasons.length > 0 ? (
				<DealsCalendar now={Date.now()} seasons={seasons} />
			) : (
				<EmptyState
					description="The next sale shows up here when it is announced."
					icon={<CalendarClock aria-hidden="true" className="size-5" />}
					title="No sale is planned yet"
				/>
			)}
			<p className="mt-6 text-[14px] text-foreground/70">
				Run a product or a shop?{" "}
				<Link
					className="font-medium text-foreground underline underline-offset-2"
					href={submitHref()}
				>
					Propose a deal
				</Link>{" "}
				once a sale takes submissions, free.
			</p>
		</PageShell>
	);
}

/** The /deals page body for /deals and /deals/[campaign]. */
export async function DealsRoute(input: DealsRouteInput) {
	const resolved = await resolveDealsRoute(input);
	if (resolved.state === "missing") {
		notFound();
	}
	if (resolved.state === "error") {
		return <ListingError title="Deals" />;
	}
	if (resolved.state === "none") {
		return <NoCampaign />;
	}

	const { campaign, campaigns, country, filters } = resolved;
	const now = Date.now();
	const apiFilters = { ...filters, campaign: campaign.slug, country };
	const [page, seasons] = await Promise.all([
		fetchDeals(apiFilters),
		fetchDealsCalendar(),
	]);
	const season = seasons?.find((item) => item.slug === campaign.slug);
	const { title } = dealsPageText(campaign, filters.country);
	const pageUrl = absoluteUrl(dealsHref(filters));
	const dealUrl = (deal: DealView) =>
		absoluteUrl(dealPath(campaign.slug, deal._id));
	const firstPage = !filters.cursor;
	// Paid spots are offered only while they can be bought.
	const sold = dealsCheckoutEnabled(process.env);
	const { banners, grid } = page
		? placeDeals(page.deals, firstPage)
		: { banners: [], grid: [] };
	const categories = [
		...new Set(
			(page?.deals ?? []).flatMap((deal) =>
				deal.category ? [deal.category] : []
			)
		),
	];
	const more = moreCountries(
		[
			...campaign.countries,
			...(page?.deals ?? []).flatMap((deal) => deal.countries),
		],
		country
	);
	const filtered = Boolean(filters.kind || filters.category);

	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} pb-16`}>
			{page && (
				<JsonLd
					data={dealsJsonLd({
						dealUrl,
						deals: grid,
						name: title,
						url: pageUrl,
					})}
				/>
			)}
			<CampaignHero
				campaign={campaign}
				country={country}
				dealCount={page?.deals.length ?? 0}
				moreDeals={Boolean(page?.nextCursor)}
				now={now}
				tagline={campaign.description || DEFAULT_TAGLINE}
			>
				{firstPage && (sold || banners.length > 0) && (
					<HeroSlots
						country={country}
						deals={banners}
						price={sold ? formatPrice("hero", "USD") : undefined}
					/>
				)}
			</CampaignHero>

			<div className="mt-10 flex flex-col gap-5">
				<div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<CountryPicker filters={filters} more={more} value={country} />
					<div className="shrink-0 self-start sm:self-auto">
						<DealShare
							label={`Share ${title}`}
							text={title}
							url={pageUrl}
							variant="button"
						/>
					</div>
				</div>

				{campaign.status === "upcoming" && (
					<UpcomingNote campaign={campaign} now={now} season={season} />
				)}

				<div className="border-t pt-5">
					<DealFilters
						campaign={campaign.slug}
						campaigns={campaigns}
						categories={categories}
						filters={filters}
						kinds={campaign.kinds}
					/>
				</div>

				{page ? (
					<>
						{grid.length === 0 && (
							<NoDeals
								campaign={campaign}
								country={country}
								filtered={filtered}
								now={now}
								season={season}
							/>
						)}
						{grid.length > 0 && (
							<section aria-label={`${campaign.name} deals`}>
								<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
									{grid.map((deal) => (
										<DealCard
											deal={deal}
											key={deal._id}
											now={now}
											shareUrl={dealUrl(deal)}
										/>
									))}
								</div>
							</section>
						)}
						<DealsLoadMore
							apiFilters={apiFilters}
							filters={filters}
							// The deals loaded for one country or filter never stay under
							// another.
							key={JSON.stringify(apiFilters)}
							nextCursor={page.nextCursor}
							now={now}
						/>
					</>
				) : (
					<ErrorState description="We could not load the deals right now. The problem is on our side. Try again in a moment." />
				)}
				<p className="text-[12.5px] text-foreground/60">
					Worldwide deals show in every country. Prices are in the seller's
					currency.
				</p>
			</div>

			<Sellers
				campaign={campaign}
				country={country}
				heroLeft={HERO_SLOTS_PER_COUNTRY - banners.length}
				now={now}
				season={season}
			/>
			<DealsCalendar
				className="mt-20"
				now={now}
				seasons={(seasons ?? []).filter((item) => item !== season)}
			/>
		</div>
	);
}
