"use client";

import {
	firstOpenKind,
	placesLeft,
	SPONSOR_KIND_LABELS,
	SPONSOR_KINDS,
	SPONSOR_PLANS,
	type SponsorKind,
	type SponsorPlan,
} from "@updatenight/config/sponsor-plans";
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
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Check } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { usePageRestored } from "@/src/hooks/use-page-restored";
import { apiBase } from "@/src/lib/api-base";
import {
	refusedText,
	requestSponsorCheckout,
} from "@/src/lib/sponsor-checkout";
import type { SlotsResponse } from "@/src/types/sponsorship";

interface AdvertiseClientProps {
	/** Null when the open places could not be read: no counts are shown. */
	slots: SlotsResponse | null;
}

const KIND_SELECT_ID = "sponsor-kind";

export function AdvertiseClient({ slots }: AdvertiseClientProps) {
	const [loading, setLoading] = useState<string | null>(null);
	const [kind, setKind] = useState<SponsorKind>(() =>
		firstOpenKind(slots?.starter)
	);

	// Back from the checkout can show this page as it was left, still busy.
	usePageRestored(useCallback(() => setLoading(null), []));

	async function handleCheckout(plan: SponsorPlan) {
		setLoading(plan.slot);
		try {
			window.location.href = await requestSponsorCheckout({
				base: apiBase(),
				kind,
				slot: plan.slot,
			});
		} catch (err) {
			toast.error(refusedText(err, "Checkout failed. Please try again."));
			setLoading(null);
		}
	}

	return (
		<div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
			{SPONSOR_PLANS.map((plan) => {
				const info = slots?.[plan.slot];
				const places = placesLeft(info, plan.perKind ? kind : null);
				const soldOut = places ? !places.available : false;
				const isLoading = loading === plan.slot;
				let buttonLabel = "Get started";
				if (isLoading) {
					buttonLabel = "Opening checkout…";
				} else if (soldOut) {
					buttonLabel = "Sold out";
				}

				return (
					<Card className="flex flex-col" key={plan.slot}>
						<CardHeader>
							<div className="mb-1 flex items-start justify-between gap-2">
								<CardTitle>{plan.name}</CardTitle>
								{places && (
									<Badge
										className={
											places.available
												? "shrink-0 border-transparent bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
												: "shrink-0 border-transparent bg-foreground/10 text-foreground/60"
										}
										variant="outline"
									>
										{places.label}
									</Badge>
								)}
							</div>
							<CardDescription>{plan.summary}</CardDescription>
						</CardHeader>
						<CardContent className="flex-1">
							<div className="mb-4 flex items-baseline gap-0.5">
								<span className="font-semibold text-2xl text-foreground tabular-nums">
									{plan.price}
								</span>
								<span className="text-muted-foreground text-sm">
									{plan.period}
								</span>
							</div>
							<ul className="space-y-1.5">
								{plan.features.map((feature) => (
									<li
										className="flex items-start gap-2 text-muted-foreground text-xs"
										key={feature}
									>
										<Check className="mt-0.5 size-3 shrink-0 text-foreground" />
										{feature}
									</li>
								))}
							</ul>
							{plan.perKind && (
								<div className="mt-4 space-y-2">
									<Label htmlFor={KIND_SELECT_ID}>Kind of entry</Label>
									<NativeSelect
										className="w-full"
										id={KIND_SELECT_ID}
										onChange={(event) =>
											setKind(event.target.value as SponsorKind)
										}
										size="sm"
										value={kind}
									>
										{SPONSOR_KINDS.map((option) => (
											<NativeSelectOption key={option} value={option}>
												{SPONSOR_KIND_LABELS[option]}
											</NativeSelectOption>
										))}
									</NativeSelect>
								</div>
							)}
						</CardContent>
						<CardFooter>
							<Button
								className="w-full"
								disabled={soldOut || loading !== null}
								onClick={() => handleCheckout(plan)}
								size="sm"
								variant={plan.perKind ? "default" : "outline"}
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
