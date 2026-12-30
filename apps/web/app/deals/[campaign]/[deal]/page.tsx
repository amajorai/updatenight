import { LocalTime } from "@updatenight/ui/components/time-zone";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DealCard } from "@/src/components/deals/deal-card";
import { ErrorState } from "@/src/components/error-state";
import { JsonLd } from "@/src/components/json-ld";
import { PageShell } from "@/src/components/page-shell";
import { lastMoment } from "@/src/lib/deal-proposal";
import {
	campaignPath,
	dealMerchant,
	dealPageText,
	dealPath,
	offerJsonLd,
	parseCampaignSlug,
	parseDealId,
} from "@/src/lib/deals";
import { fetchCampaigns, fetchDeal } from "@/src/lib/deals-api";
import { absoluteUrl, breadcrumbJsonLd } from "@/src/lib/json-ld";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

interface Props {
	params: Promise<{ campaign: string; deal: string }>;
}

/**
 * The campaign and deal of the route. "missing" when either is unknown or
 * not public, "error" when the API could not be read.
 */
async function resolveDeal(params: Props["params"]) {
	const raw = await params;
	const campaignSlug = parseCampaignSlug(raw.campaign);
	const dealId = parseDealId(raw.deal);
	if (!(campaignSlug && dealId)) {
		return { state: "missing" } as const;
	}
	const campaigns = await fetchCampaigns();
	if (!campaigns) {
		return { state: "error" } as const;
	}
	const campaign = campaigns.find((item) => item.slug === campaignSlug);
	if (!campaign) {
		return { state: "missing" } as const;
	}
	const deal = await fetchDeal(campaign.slug, dealId);
	if (deal === null) {
		return { state: "error" } as const;
	}
	if (!deal) {
		return { state: "missing" } as const;
	}
	return { state: "ok", campaign, deal } as const;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const resolved = await resolveDeal(params);
	if (resolved.state === "missing") {
		return NOT_FOUND_METADATA;
	}
	if (resolved.state === "error") {
		return { title: "Deals", robots: { index: false } };
	}
	const { campaign, deal } = resolved;
	const { title, description } = dealPageText(deal, campaign);
	const canonical = dealPath(campaign.slug, deal._id);
	return {
		title,
		description,
		alternates: { canonical },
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

/** /deals/[campaign]/[deal]: one deal's own page, the target of share links. */
export default async function DealPage({ params }: Props) {
	const resolved = await resolveDeal(params);
	if (resolved.state === "missing") {
		notFound();
	}
	if (resolved.state === "error") {
		return (
			<PageShell width="narrow">
				<ErrorState description="We could not load this deal right now. The problem is on our side. Try again in a moment." />
			</PageShell>
		);
	}
	const { campaign, deal } = resolved;
	const now = Date.now();
	const merchant = dealMerchant(deal);
	const path = dealPath(campaign.slug, deal._id);
	const listPath = campaignPath(campaign.slug);

	return (
		<PageShell width="narrow">
			<JsonLd
				data={{
					"@context": "https://schema.org",
					...offerJsonLd(deal, absoluteUrl(path)),
				}}
			/>
			<JsonLd
				data={breadcrumbJsonLd([
					{ name: "Deals", path: "/deals" },
					{ name: campaign.name, path: listPath },
					{ name: merchant.name, path },
				])}
			/>
			<Link
				className="inline-flex items-center gap-1.5 text-[14px] text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				href={listPath}
			>
				<ArrowLeft aria-hidden="true" className="size-4" />
				All {campaign.name} deals
			</Link>
			<h1 className="mt-4 font-semibold text-[26px] text-foreground leading-tight tracking-tight sm:text-[30px]">
				{merchant.name} {campaign.name} deal
			</h1>
			<p className="mt-1 text-[14px] text-foreground/60">
				Valid until <LocalTime format="date" value={lastMoment(deal.endsAt)} />.
				Worldwide deals work in every country.
			</p>
			<div className="mt-6 max-w-md">
				<DealCard deal={deal} now={now} shareUrl={absoluteUrl(path)} />
			</div>
		</PageShell>
	);
}
