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

async function fetchSlots(): Promise<SlotsResponse> {
	try {
		const res = await fetch(`${SERVER_URL}/api/sponsorships/slots`, {
			next: { revalidate: 60 },
		});
		if (!res.ok) {
			throw new Error("Failed to fetch slots");
		}
		return await res.json();
	} catch {
		return {
			starter: { maxSlots: 5, activeCount: 0, available: true },
			newsletter: { maxSlots: 3, activeCount: 0, available: true },
			platinum: { maxSlots: 1, activeCount: 0, available: true },
			spotlight: { maxSlots: null, activeCount: 0, available: true },
		};
	}
}

export default async function AdvertisePage() {
	// The plans are off until NEXT_PUBLIC_ADS_ENABLED is on (see ads-flag).
	// Nothing on the site links here then, so an old bookmark or search
	// result lands on the home page. The redirect is temporary, so the page
	// can come back when the flag is turned on.
	if (!ADS_ENABLED) {
		redirect("/");
	}
	const slots = await fetchSlots();

	return (
		<PageShell>
			<PageHeader className="mb-10" title="Advertise on Update Night" />

			<SeasonalDealBanner audience="sponsors" />
			<AdvertiseClient slots={slots} />

			<div className="mt-8 space-y-3">
				<h2 className="font-medium text-base text-foreground">
					Common questions
				</h2>
				{[
					{
						q: "Who will see my ad?",
						a: "Developers and technical founders actively evaluating AI tools, SDKs, frameworks, and infrastructure. Subscribers opted in to the weekly newsletter.",
					},
					{
						q: "When does my sponsorship go live?",
						a: "After checkout you will be redirected to fill out your sponsorship details. We review and activate within 24 hours.",
					},
					{
						q: "Can I cancel a monthly sponsorship?",
						a: "Yes. Cancel any time from your Polar dashboard. Your slot stays active until the end of the billing period.",
					},
					{
						q: "What is the Spotlight option?",
						a: "A one-time, 30-day featured badge on your listing plus one newsletter shoutout. No recurring charge.",
					},
				].map(({ q, a }) => (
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
