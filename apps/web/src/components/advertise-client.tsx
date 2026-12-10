"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { Check } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { apiBase } from "@/src/lib/api-base";
import type { SlotsResponse } from "@/src/types/sponsorship";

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

interface AdvertiseClientProps {
	slots: SlotsResponse;
}

export function AdvertiseClient({ slots }: AdvertiseClientProps) {
	const [loading, setLoading] = useState<string | null>(null);

	async function handleCheckout(slot: string) {
		setLoading(slot);
		try {
			const res = await fetch(`${apiBase()}/api/sponsorships/checkout`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				credentials: "include",
				body: JSON.stringify({ slot }),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(
					(err as { message?: string }).message ?? "Checkout failed"
				);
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
		if (!info) {
			return { available: true, label: null };
		}
		if (slot === "spotlight") {
			return { available: true, label: "Unlimited slots" };
		}
		const remaining =
			info.maxSlots === null ? null : info.maxSlots - info.activeCount;
		return {
			available: info.available,
			label: info.available
				? `${remaining} slot${remaining === 1 ? "" : "s"} available`
				: "Sold out",
		};
	}

	return (
		<div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
			{TIERS.map((tier) => {
				const { available, label } = getAvailability(tier.slot);
				const isLoading = loading === tier.slot;
				let buttonLabel = "Get started";
				if (isLoading) {
					buttonLabel = "Redirecting…";
				} else if (!available) {
					buttonLabel = "Sold out";
				}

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
								<span className="text-muted-foreground text-sm">
									{tier.period}
								</span>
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
								disabled={
									(!available && tier.slot !== "spotlight") || isLoading
								}
								onClick={() => handleCheckout(tier.slot)}
								size="sm"
								variant={tier.accent ? "default" : "outline"}
							>
								{buttonLabel}
							</Button>
						</CardFooter>
					</Card>
				);
			})}
		</div>
	);
}
