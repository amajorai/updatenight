import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Check } from "lucide-react";
import { useState } from "react";
import {
	firstOpenKind,
	placesLeft,
	SPONSOR_FAQ,
	SPONSOR_KIND_LABELS,
	SPONSOR_KINDS,
	SPONSOR_PLANS,
	sponsorCheckoutBody,
	type SponsorKind,
	type SponsorPlan,
	type SponsorSlotInfo,
} from "@updatenight/config/sponsor-plans";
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
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { toast } from "sonner";
import { ADS_ENABLED } from "@/lib/ads-flag";

type SlotsResponse = Partial<Record<SponsorPlan["slot"], SponsorSlotInfo>>;

// The open places of each placement. Null when they cannot be read: the page
// then shows no counts, and the checkout still checks them.
const fetchSlots = createServerFn({ method: "GET" }).handler(
	async (): Promise<SlotsResponse | null> => {
		try {
			const res = await fetch(
				`${process.env.VITE_SERVER_URL ?? ""}/api/sponsorships/slots`,
			);
			if (!res.ok) return null;
			return (await res.json()) as SlotsResponse;
		} catch {
			return null;
		}
	},
);

export const Route = createFileRoute("/advertise")({
	// The plans are on unless VITE_ADS_ENABLED turns them off (ads-flag).
	// Nothing links here then, so an old link lands on the home page.
	beforeLoad: () => {
		if (!ADS_ENABLED) {
			throw redirect({ to: "/" });
		}
	},
	loader: () => fetchSlots(),
	head: () => ({
		meta: [
			{ title: "Advertise | Update Night" },
			{
				name: "description",
				content:
					"Sponsor Update Night and get in front of builders choosing their next tool.",
			},
		],
	}),
	component: AdvertisePage,
});

const KIND_SELECT_ID = "sponsor-kind";

function AdvertisePage() {
	const slots = Route.useLoaderData();
	const [loading, setLoading] = useState<string | null>(null);
	const [kind, setKind] = useState<SponsorKind>(() =>
		firstOpenKind(slots?.starter),
	);

	async function handleCheckout(plan: SponsorPlan) {
		setLoading(plan.slot);
		try {
			const res = await fetch(
				`${import.meta.env.VITE_SERVER_URL ?? ""}/api/sponsorships/checkout`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					credentials: "include",
					body: JSON.stringify(sponsorCheckoutBody(plan.slot, kind)),
				},
			);
			const body = (await res.json().catch(() => ({}))) as {
				error?: string;
				message?: string;
				url?: string;
			};
			if (!res.ok || !body.url) {
				throw new Error(body.error ?? body.message ?? "Checkout failed");
			}
			window.location.href = body.url;
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Checkout failed");
			setLoading(null);
		}
	}

	return (
		<div className="container mx-auto max-w-5xl px-4 py-12">
			<div className="mb-10 text-center">
				<h1 className="mb-3 font-semibold text-3xl text-foreground tracking-tight">
					Advertise on Update Night
				</h1>
				<p className="mx-auto max-w-xl text-base text-muted-foreground">
					Put your product in front of people choosing AI tools, agent
					skills, MCP servers and components.
				</p>
			</div>

			{!slots && (
				<p className="mb-4 text-muted-foreground text-sm">
					Open places could not be loaded. Checkout still checks them.
				</p>
			)}

			<div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
				{SPONSOR_PLANS.map((plan) => {
					const places = placesLeft(
						slots?.[plan.slot],
						plan.perKind ? kind : null,
					);
					const soldOut = places ? !places.available : false;
					const isLoading = loading === plan.slot;
					let buttonLabel = "Get started";
					if (isLoading) buttonLabel = "Opening checkout…";
					else if (soldOut) buttonLabel = "Sold out";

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
													: "shrink-0 border-transparent bg-foreground/10 text-foreground/50"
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
		</div>
	);
}
