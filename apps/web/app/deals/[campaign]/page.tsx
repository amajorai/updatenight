import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
	DealsRoute,
	dealsRouteMetadata,
	type RawSearchParams,
} from "@/src/components/deals/deals-route";
import { parseCampaignSlug } from "@/src/lib/deals";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

interface Props {
	params: Promise<{ campaign: string }>;
	searchParams: Promise<RawSearchParams>;
}

export async function generateMetadata({
	params,
	searchParams,
}: Props): Promise<Metadata> {
	const campaignSlug = parseCampaignSlug((await params).campaign);
	if (!campaignSlug) {
		return NOT_FOUND_METADATA;
	}
	return dealsRouteMetadata({
		campaignSlug,
		searchParams: await searchParams,
	});
}

/** /deals/[campaign]: one campaign's deals, filtered by the URL. */
export default async function CampaignDealsPage({
	params,
	searchParams,
}: Props) {
	const campaignSlug = parseCampaignSlug((await params).campaign);
	if (!campaignSlug) {
		notFound();
	}
	return (
		<DealsRoute campaignSlug={campaignSlug} searchParams={await searchParams} />
	);
}
