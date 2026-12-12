import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Check } from "lucide-react";
import { useState } from "react";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardFooter,
	CardHeader,
	CardTitle,
	CardDescription,
} from "@updatenight/ui/components/card";
import { toast } from "sonner";
import { ADS_ENABLED } from "@/lib/ads-flag";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SlotAvailability {
	maxSlots: number | null;
	activeCount: number;
	available: boolean;
}

interface SlotsResponse {
	starter: SlotAvailability;
	newsletter: SlotAvailability;
	platinum: SlotAvailability;
	spotlight: SlotAvailability;
}

// ---------------------------------------------------------------------------
// Server function
// ---------------------------------------------------------------------------

const fetchSlots = createServerFn({ method: "GET" }).handler(
	async (): Promise<SlotsResponse> => {
		try {
			const res = await fetch(
				`${process.env.VITE_SERVER_URL ?? ""}/api/sponsorships/slots`,
			);
			if (!res.ok) throw new Error("Failed to fetch slots");
			return await res.json();
		} catch {
			return {
				starter: { maxSlots: 5, activeCount: 0, available: true },
				newsletter: { maxSlots: 3, activeCount: 0, available: true },
				platinum: { maxSlots: 1, activeCount: 0, available: true },
				spotlight: { maxSlots: null, activeCount: 0, available: true },
			};
		}
	},
);

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/advertise")({
	// The plans are off until VITE_ADS_ENABLED is on (ads-flag). Nothing
	// links here then, so an old link lands on the home page.
	beforeLoad: () => {
		if (!ADS_ENABLED) {
			throw redirect({ to: "/" });
		}
	},
	loader: () => fetchSlots(),
	head: () => ({
		meta: [
			{ title: "Advertise — Update Night" },
			{
				name: "description",
				content:
					"Reach 10,000+ AI developers. Sponsor Update Night and get in front of builders choosing their next tool.",
			},
		],
	}),
	component: AdvertisePage,
});

// ---------------------------------------------------------------------------
// Tier definitions
// ---------------------------------------------------------------------------

const TIERS = [
	{
		slot: "starter",
		name: "Starter",
		price: "$149",
		period: "/mo",
		tagline: "Directory Listing Badge",
		features: [
			"Sponsored badge on listing",
			"Higher in search results",
			"Monthly renewal",
		],
		accent: false,
	},
	{
		slot: "newsletter",
		name: "Newsletter",
		price: "$349",
		period: "/mo",
		tagline: "Newsletter Feature",
		features: [
			"Everything in Starter",
			"Weekly newsletter placement",
			"Dedicated section header",
		],
		accent: true,
	},
	{
		slot: "platinum",
		name: "Platinum",
		price: "$749",
		period: "/mo",
		tagline: "Homepage Hero",
		features: [
			"Everything in Newsletter",
			"Homepage hero banner",
			"Max visibility",
		],
		accent: false,
	},
	{
		slot: "spotlight",
		name: "Spotlight",
		price: "$299",
		period: " one-time",
		tagline: "30-Day Spotlight",
		features: [
			"30-day featured badge",
			"One newsletter shoutout",
			"No renewal required",
		],
		accent: false,
	},
] as const;

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function AdvertisePage() {
	const slots = Route.useLoaderData();
	const [loading, setLoading] = useState<string | null>(null);

	async function handleCheckout(slot: string) {
		setLoading(slot);
		try {
			const res = await fetch(
				`${import.meta.env.VITE_SERVER_URL ?? ""}/api/sponsorships/checkout`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					credentials: "include",
					body: JSON.stringify({ slot }),
				},
			);
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error((err as { message?: string }).message ?? "Checkout failed");
			}
			const result = (await res.json()) as { url: string };
			window.location.href = result.url;
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Something went wrong");
			setLoading(null);
		}
	}

	function getAvailability(slot: string) {
		const info = slots[slot as keyof SlotsResponse];
		if (!info) return { available: true, label: null };
		if (slot === "spotlight") return { available: true, label: "Unlimited slots" };
		const remaining = info.maxSlots !== null ? info.maxSlots - info.activeCount : null;
		return {
			available: info.available,
			label: info.available
				? `${remaining} slot${remaining === 1 ? "" : "s"} available`
				: "Sold out",
		};
	}

	return (
		<div className="container mx-auto max-w-5xl px-4 py-12">
			<div className="mb-10 text-center">
				<h1 className="mb-3 font-semibold text-3xl text-foreground tracking-tight">
					Reach 10,000+ AI developers
				</h1>
				<p className="mx-auto max-w-xl text-base text-muted-foreground">
					Update Night is the go-to catalog for builders choosing AI tools. Put your product in front of the people who matter.
				</p>
			</div>

			<div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
				{TIERS.map((tier) => {
					const { available, label } = getAvailability(tier.slot);
					const isLoading = loading === tier.slot;

					return (
						<Card
							className={
								tier.accent
									? "border border-foreground/30 ring-2 ring-foreground/10"
									: ""
							}
							key={tier.slot}
						>
							<CardHeader>
								<div className="mb-1 flex items-start justify-between gap-2">
									<CardTitle>{tier.name}</CardTitle>
									{label && (
										<Badge
											className={
												available
													? "shrink-0 border-transparent bg-emerald-500/15 text-emerald-400"
													: "shrink-0 border-transparent bg-foreground/10 text-foreground/40"
											}
											variant="outline"
										>
											{label}
										</Badge>
									)}
								</div>
								<CardDescription>{tier.tagline}</CardDescription>
							</CardHeader>
							<CardContent>
								<div className="mb-4 flex items-baseline gap-0.5">
									<span className="font-semibold text-2xl text-foreground tabular-nums">
										{tier.price}
									</span>
									<span className="text-muted-foreground text-sm">{tier.period}</span>
								</div>
								<ul className="space-y-1.5">
									{tier.features.map((f) => (
										<li
											className="flex items-start gap-2 text-muted-foreground text-xs"
											key={f}
										>
											<Check className="mt-0.5 size-3 shrink-0 text-foreground" />
											{f}
										</li>
									))}
								</ul>
							</CardContent>
							<CardFooter>
								<Button
									className="w-full"
									disabled={(!available && tier.slot !== "spotlight") || isLoading}
									onClick={() => handleCheckout(tier.slot)}
									size="sm"
									variant={tier.accent ? "default" : "outline"}
								>
									{isLoading ? "Redirecting…" : available ? "Get started" : "Sold out"}
								</Button>
							</CardFooter>
						</Card>
					);
				})}
			</div>

			<div className="mt-8 space-y-3">
				<h2 className="font-medium text-base text-foreground">Common questions</h2>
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
							<p className="text-muted-foreground text-sm leading-relaxed">{a}</p>
						</CardContent>
					</Card>
				))}
			</div>
		</div>
	);
}
