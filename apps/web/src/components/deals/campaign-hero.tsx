import { DealCard } from "@/src/components/deals/deal-card";
import { type DealView, dealShareUrl } from "@/src/lib/deals";

/**
 * The paid hero slot at the top of a campaign. Renders nothing without
 * hero deals. A placeholder for the Designer's layout: keep the props.
 */
export function CampaignHero({
	campaignName,
	deals,
	pageUrl,
}: {
	campaignName: string;
	deals: readonly DealView[];
	/** Absolute URL of the page; each card shares it with its own anchor. */
	pageUrl: string;
}) {
	if (deals.length === 0) {
		return null;
	}
	return (
		<section aria-label={`${campaignName} hero deals`} className="mb-8">
			<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{deals.map((deal) => (
					<DealCard
						deal={deal}
						key={deal._id}
						shareUrl={dealShareUrl(pageUrl, deal)}
					/>
				))}
			</div>
		</section>
	);
}
