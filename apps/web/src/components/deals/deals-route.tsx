import { WORLDWIDE } from "@updatenight/types/deals";
import { EmptyState } from "@updatenight/ui/components/empty";
import { ArrowRight, CalendarClock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CampaignHero } from "@/src/components/deals/campaign-hero";
import { CountryPicker } from "@/src/components/deals/country-picker";
import { DealCard } from "@/src/components/deals/deal-card";
import { DealFilters } from "@/src/components/deals/deal-filters";
import { DealShare } from "@/src/components/deals/deal-share";
import { DealsLoadMore } from "@/src/components/deals/deals-load-more";
import { DealsPricing } from "@/src/components/deals/deals-pricing";
import { HeroSlots } from "@/src/components/deals/hero-slots";
import { formatPrice } from "@/src/components/deals/prices";
import { ErrorState } from "@/src/components/error-state";
import { JsonLd } from "@/src/components/json-ld";
import { ListingError } from "@/src/components/listing-error";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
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
	formatDealDate,
	HERO_SLOTS_PER_COUNTRY,
	isRepeatView,
	moreCountries,
	parseDealFilters,
	pickCampaign,
	splitHeroDeals,
} from "@/src/lib/deals";
import { fetchCampaigns, fetchDeals } from "@/src/lib/deals-api";
import { absoluteUrl } from "@/src/lib/json-ld";

/** Where merchants list a deal (built by the deals-owner branch). */
export const SUBMIT_HREF = "/deals/submit";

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
}: {
	campaign: CampaignView;
	country: string;
	filtered: boolean;
}) {
	const place =
		country === WORLDWIDE ? "worldwide" : `for ${countryName(country)}`;
	return (
		<div className="rounded-2xl border border-dashed px-6 py-14 text-center">
			<p className="font-semibold text-[16px] text-foreground">
				No {campaign.name} deals {place} yet
			</p>
			<p className="mx-auto mt-1 max-w-md text-[14px] text-foreground/55">
				{filtered
					? "Try another category, or check back soon. "
					: "Deals show up here as merchants list them. "}
				Run a product or a shop that sells {place}?
			</p>
			<Link
				className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-4 font-medium text-[14px] text-background outline-none transition-colors hover:bg-foreground/85 focus-visible:ring-2 focus-visible:ring-ring"
				href={SUBMIT_HREF}
			>
				List your deal, free
				<ArrowRight aria-hidden="true" className="size-4" />
			</Link>
		</div>
	);
}

function UpcomingNote({ campaign }: { campaign: CampaignView }) {
	return (
		<p className="rounded-2xl bg-foreground/[0.04] px-4 py-3 text-[14px] text-foreground/70">
			<CalendarClock
				aria-hidden="true"
				className="mr-2 inline size-4 align-[-3px]"
			/>
			{campaign.name} opens on{" "}
			<time dateTime={campaign.startsAt}>
				{formatDealDate(campaign.startsAt)}
			</time>
			. Run a product or a shop?{" "}
			<Link
				className="font-medium text-foreground underline underline-offset-2"
				href={SUBMIT_HREF}
			>
				List your deal now
			</Link>
			, free.
		</p>
	);
}

function Sellers({
	campaign,
	country,
	heroLeft,
}: {
	campaign: CampaignView;
	country: string;
	heroLeft: number;
}) {
	return (
		<section
			aria-labelledby="owners-title"
			className="mt-20 scroll-mt-24"
			id="owners"
		>
			<div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
				<div>
					<p className="mb-1 font-medium text-[12px] text-foreground/45 uppercase tracking-wider">
						For sellers
					</p>
					<h2
						className="font-semibold text-[26px] text-foreground leading-tight tracking-tight sm:text-[30px]"
						id="owners-title"
					>
						Running a {campaign.name} sale? List it here.
					</h2>
				</div>
				<Link
					className="inline-flex h-11 w-fit shrink-0 items-center gap-2 rounded-full bg-foreground px-5 font-medium text-[14.5px] text-background outline-none transition-colors hover:bg-foreground/85 focus-visible:ring-2 focus-visible:ring-ring"
					href={SUBMIT_HREF}
				>
					List a deal, free
					<ArrowRight aria-hidden="true" className="size-4" />
				</Link>
			</div>
			<DealsPricing country={country} heroLeft={heroLeft} />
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

/** The /deals page body for /deals and /deals/[campaign]. */
export async function DealsRoute(input: DealsRouteInput) {
	const resolved = await resolveDealsRoute(input);
	if (resolved.state === "missing") {
		notFound();
	}
	if (resolved.state === "error") {
		return (
			<ListingError
				subtitle="Software and shop deals, with their codes, countries and end dates."
				title="Deals"
			/>
		);
	}
	if (resolved.state === "none") {
		return (
			<PageShell>
				<PageHeader
					className="mb-8"
					subtitle="Software and shop deals, with their codes, countries and end dates."
					title="Deals"
				/>
				<EmptyState
					action={
						<Link
							className="font-medium text-foreground text-sm underline underline-offset-2"
							href={SUBMIT_HREF}
						>
							List your deal
						</Link>
					}
					description="The next deal campaign shows up here when it is announced. Merchants can already list a deal."
					icon={<CalendarClock aria-hidden="true" className="size-5" />}
					title="No deal campaign right now"
				/>
			</PageShell>
		);
	}

	const { campaign, campaigns, country, filters } = resolved;
	const now = Date.now();
	const apiFilters = { ...filters, campaign: campaign.slug, country };
	const page = await fetchDeals(apiFilters);
	const { title } = dealsPageText(campaign, filters.country);
	const pageUrl = absoluteUrl(dealsHref(filters));
	const dealUrl = (deal: DealView) =>
		absoluteUrl(dealPath(campaign.slug, deal._id));
	const firstPage = !filters.cursor;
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
		<div className="mx-auto w-full max-w-6xl px-4 pt-4 pb-16 sm:px-6 sm:pt-6">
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
				{firstPage && (
					<HeroSlots
						country={country}
						deals={banners}
						price={formatPrice("hero", "USD")}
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

				{campaign.status === "upcoming" && <UpcomingNote campaign={campaign} />}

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
							/>
						)}
						{grid.length > 0 && (
							<section aria-label={`${campaign.name} deals`}>
								<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
							nextCursor={page.nextCursor}
							now={now}
						/>
					</>
				) : (
					<ErrorState description="We could not load the deals right now. The problem is on our side. Try again in a moment." />
				)}
				<p className="text-[12.5px] text-foreground/40">
					Worldwide deals show in every country. Prices are in the seller's
					currency.
				</p>
			</div>

			<Sellers
				campaign={campaign}
				country={country}
				heroLeft={HERO_SLOTS_PER_COUNTRY - banners.length}
			/>
		</div>
	);
}
