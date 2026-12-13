import { SPONSOR_FAQ } from "@updatenight/config/sponsor-plans";
import { Card, CardContent } from "@updatenight/ui/components/card";
import { redirect } from "next/navigation";
import { AdvertiseClient } from "@/src/components/advertise-client";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { SeasonalDealBanner } from "@/src/components/seasonal-deal-banner";
import { ADS_ENABLED } from "@/src/lib/ads-flag";
import { advertiseMetadata } from "@/src/lib/seo/pages";
import type { SlotsResponse } from "@/src/types/sponsorship";

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? "";

export const metadata = advertiseMetadata;

// The open places of each placement. Null when they cannot be read: the page
// then shows no counts, and the checkout still checks them.
async function fetchSlots(): Promise<SlotsResponse | null> {
	try {
		const res = await fetch(`${SERVER_URL}/api/sponsorships/slots`, {
			next: { revalidate: 60 },
		});
		if (!res.ok) {
			return null;
		}
		return (await res.json()) as SlotsResponse;
	} catch {
		return null;
	}
}

export default async function AdvertisePage() {
	// The plans are on unless NEXT_PUBLIC_ADS_ENABLED turns them off (see
	// ads-flag). Nothing on the site links here then, so an old bookmark or
	// search result lands on the home page. The redirect is temporary, so the
	// page can come back when the flag is on again.
	if (!ADS_ENABLED) {
		redirect("/");
	}
	const slots = await fetchSlots();

	return (
		<PageShell>
			<PageHeader className="mb-10" title="Advertise on Update Night" />

			<SeasonalDealBanner audience="sponsors" />
			{!slots && (
				<p className="mb-4 text-muted-foreground text-sm">
					Open places could not be loaded. Checkout still checks them.
				</p>
			)}
			<AdvertiseClient slots={slots} />

			<div className="mt-8 space-y-3">
				<h2 className="font-medium text-base text-foreground">
					Common questions
				</h2>
				{SPONSOR_FAQ.map(({ q, a }) => (
					<Card key={q} size="sm">
						<CardContent>
							<p className="mb-1 font-medium text-foreground text-sm">{q}</p>
							<p className="text-muted-foreground text-sm leading-relaxed">
								{a}
							</p>
						</CardContent>
					</Card>
				))}
			</div>
		</PageShell>
	);
}
