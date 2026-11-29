import { EmptyState } from "@updatenight/ui/components/empty";
import { BadgePercent, CalendarClock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { CampaignHero } from "@/src/components/deals/campaign-hero";
import { DealCard } from "@/src/components/deals/deal-card";
import { DealFilters } from "@/src/components/deals/deal-filters";
import { DealShare } from "@/src/components/deals/deal-share";
import { DealsLoadMore } from "@/src/components/deals/deals-load-more";
import { JsonLd } from "@/src/components/json-ld";
import { ListingError } from "@/src/components/listing-error";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import {
	type CampaignView,
	canonicalDealsPath,
	countdownTo,
	countryName,
	type DealsPage,
	dealShareUrl,
	dealsApiPath,
	dealsHref,
	dealsJsonLd,
	dealsPageText,
	type DealFilters as Filters,
	formatCountdown,
	formatDealDate,
	parseDealFilters,
	pickCampaign,
	splitHeroDeals,
} from "@/src/lib/deals";
import { absoluteUrl } from "@/src/lib/json-ld";
import { serverFetch } from "@/src/lib/server-api";

/** Where merchants list a deal (built by the deals-owner branch). */
const SUBMIT_HREF = "/deals/submit";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Open and upcoming campaigns; null when the API call fails. */
const fetchCampaigns = cache(async (): Promise<CampaignView[] | null> => {
	try {
		const { campaigns } = await serverFetch<{ campaigns: CampaignView[] }>(
			"/api/campaigns"
		);
		return campaigns;
	} catch {
		return null;
	}
});

async function fetchDeals(filters: Filters): Promise<DealsPage | null> {
	try {
		return await serverFetch<DealsPage>(dealsApiPath(filters));
	} catch {
		// null, not an empty page, so a failed call never looks like "no deals".
		return null;
	}
}

/** The filters the page shows: the URL's, with the campaign resolved. */
async function resolvePage(searchParams: SearchParams) {
	const asked = parseDealFilters(await searchParams);
	const campaigns = await fetchCampaigns();
	const campaign = campaigns
		? pickCampaign(campaigns, asked.campaign, new Date())
		: undefined;
	const filters: Filters = { ...asked, campaign: campaign?.slug };
	return { asked, campaign, campaigns, filters };
}

export async function generateMetadata({
	searchParams,
}: {
	searchParams: SearchParams;
}): Promise<Metadata> {
	const { asked, campaign, filters } = await resolvePage(searchParams);
	const { title, description } = dealsPageText(campaign, filters.country);
	const canonical = canonicalDealsPath(filters);
	// A later page of the list or a filtered view repeats the canonical page.
	const repeat = Boolean(asked.cursor || asked.kind || asked.category);
	return {
		title,
		description,
		alternates: { canonical },
		robots: repeat ? { index: false, follow: true } : undefined,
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

function UpcomingNote({ campaign }: { campaign: CampaignView }) {
	const countdown = formatCountdown(countdownTo(campaign.startsAt, new Date()));
	return (
		<section
			aria-label={`${campaign.name} starts soon`}
			className="mb-8 rounded-xl border border-border bg-card p-4 text-card-foreground"
		>
			<p className="flex items-center gap-2 font-medium text-foreground text-sm">
				<CalendarClock aria-hidden="true" className="size-4" />
				{campaign.name} starts{" "}
				<time dateTime={campaign.startsAt}>
					{formatDealDate(campaign.startsAt)}
				</time>
				{countdown ? `, in ${countdown}` : ""}
			</p>
			<p className="mt-1 text-muted-foreground text-sm">
				Run a product or a shop?{" "}
				<Link
					className="font-medium text-foreground underline underline-offset-2"
					href={SUBMIT_HREF}
				>
					List your deal
				</Link>{" "}
				for {campaign.name}, free.
			</p>
		</section>
	);
}

function NoDeals({ country }: { country: string | undefined }) {
	const place = country ? ` for ${countryName(country)}` : "";
	return (
		<EmptyState
			action={
				<Link
					className="font-medium text-foreground text-sm underline underline-offset-2"
					href={SUBMIT_HREF}
				>
					List your deal
				</Link>
			}
			description={`Own a product or a shop that sells${place}? List your deal here, free.`}
			icon={<BadgePercent aria-hidden="true" className="size-5" />}
			title={`No deals${place} yet`}
		/>
	);
}

export default async function DealsPageRoute({
	searchParams,
}: {
	searchParams: SearchParams;
}) {
	const { campaign, campaigns, filters } = await resolvePage(searchParams);
	const { title } = dealsPageText(campaign, filters.country);
	const subtitle =
		campaign?.description ??
		"Software and shop deals, with their codes, countries and end dates.";

	if (!campaigns) {
		return <ListingError subtitle={subtitle} title="Deals" />;
	}

	if (!campaign) {
		return (
			<PageShell>
				<PageHeader className="mb-8" subtitle={subtitle} title="Deals" />
				<EmptyState
					description="The next deal campaign shows up here when it is announced."
					icon={<CalendarClock aria-hidden="true" className="size-5" />}
					title="No deal campaign right now"
				/>
			</PageShell>
		);
	}

	const page = await fetchDeals(filters);
	if (!page) {
		return <ListingError subtitle={subtitle} title={title} />;
	}

	const pageUrl = absoluteUrl(dealsHref(filters));
	const firstPage = !filters.cursor;
	const { hero, grid } = firstPage
		? splitHeroDeals(page.deals)
		: { hero: [], grid: splitHeroDeals(page.deals).grid };
	const shown = [...hero, ...grid];
	const categories = [
		...new Set(
			page.deals.flatMap((deal) => (deal.category ? [deal.category] : []))
		),
	];
	const countries = [
		...campaign.countries,
		...page.deals.flatMap((deal) => deal.countries),
	];
	const ends = formatDealDate(campaign.endsAt);

	return (
		<PageShell>
			<JsonLd data={dealsJsonLd({ deals: shown, name: title, url: pageUrl })} />
			<PageHeader
				actions={
					<DealShare
						label={`Share ${title}`}
						text={title}
						url={pageUrl}
						variant="button"
					/>
				}
				className="mb-6"
				eyebrow={
					campaign.status === "open" && ends ? `Until ${ends}` : undefined
				}
				subtitle={subtitle}
				title={title}
			/>

			<div className="mb-8">
				<DealFilters
					campaigns={campaigns}
					categories={categories}
					countries={countries}
					filters={filters}
					kinds={campaign.kinds}
				/>
			</div>

			{campaign.status === "upcoming" && <UpcomingNote campaign={campaign} />}

			<CampaignHero
				campaignName={campaign.name}
				deals={hero}
				pageUrl={pageUrl}
			/>

			{shown.length === 0 ? (
				<NoDeals country={filters.country} />
			) : (
				grid.length > 0 && (
					<section aria-label={`${campaign.name} deals`}>
						<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
							{grid.map((deal) => (
								<DealCard
									deal={deal}
									key={deal._id}
									shareUrl={dealShareUrl(pageUrl, deal)}
								/>
							))}
						</div>
					</section>
				)
			)}

			<DealsLoadMore
				filters={filters}
				nextCursor={page.nextCursor}
				pageUrl={pageUrl}
			/>
		</PageShell>
	);
}
