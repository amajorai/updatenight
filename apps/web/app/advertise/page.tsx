import { Card, CardContent } from "@updatenight/ui/components/card";
import type { Metadata } from "next";
import { AdvertiseClient } from "@/src/components/advertise-client";
import { SeasonalDealBanner } from "@/src/components/seasonal-deal-banner";
import type { SlotsResponse } from "@/src/types/sponsorship";

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? "";

export const metadata: Metadata = {
	title: "Advertise — Update Night",
	description:
		"Reach 10,000+ AI developers. Sponsor Update Night and get in front of builders choosing their next tool.",
};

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
	const slots = await fetchSlots();

	return (
		<div className="container mx-auto max-w-5xl px-4 py-12">
			<div className="mb-10 text-center">
				<h1 className="mb-3 font-semibold text-3xl text-foreground tracking-tight">
					Reach 10,000+ AI developers
				</h1>
				<p className="mx-auto max-w-xl text-base text-muted-foreground">
					Update Night is the go-to catalog for builders choosing AI tools. Put
					your product in front of the people who matter.
				</p>
			</div>

			<SeasonalDealBanner audience="sponsors" />
			<AdvertiseClient serverUrl={SERVER_URL} slots={slots} />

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
						a: "Yes — cancel any time from your Polar dashboard. Your slot stays active until the end of the billing period.",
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
		</div>
	);
}
