import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type { Tier } from "@updatenight/types";
import { Badge } from "@updatenight/ui/components/badge";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { Progress } from "@updatenight/ui/components/progress";
import { SlidingNumber } from "@updatenight/ui/components/sliding-number";
import { Check } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { authMiddleware } from "@/middleware/auth";

const createCheckoutFn = createServerFn({ method: "POST" })
	.inputValidator((data: { tier: Tier; period: "monthly" | "yearly" }) => data)
	.middleware([authMiddleware])
	.handler(async ({ data, context }) => {
		if (!context.session) {
			throw new Error("Not authenticated");
		}
		const { createCheckout } = await import("@updatenight/payments");
		return createCheckout(context.session.user.id, data.tier, data.period);
	});

const fetchPricingData = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		try {
			const { connectMongo, Subscription } = await import("@updatenight/db");
			await connectMongo();
			const [lifetimeCount, userSub] = await Promise.all([
				Subscription.countDocuments({ tier: "lifetime", status: "active" }),
				context.session
					? Subscription.findOne({
							userId: context.session.user.id,
							status: "active",
						}).lean()
					: null,
			]);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
			const sub = userSub as any;
			return {
				count: lifetimeCount,
				userTier: (sub?.tier ?? null) as "free" | "pro" | "studio" | "lifetime" | null,
			};
		} catch {
			return { count: 0, userTier: null };
		}
	});

export const Route = createFileRoute("/pricing")({
	loader: () => fetchPricingData(),
	head: () => ({
		meta: [
			{ title: "Pricing — Update Night" },
			{
				name: "description",
				content:
					"The catalog is always free. Pro unlocks unlimited semantic search, personal library, and more from $0.27/day.",
			},
		],
	}),
	component: PricingPage,
});

const TIERS = [
	{
		name: "Free",
		monthly: { price: 0, subtext: null },
		yearly: { price: 0, subtext: null },
		description: "Browse the full catalog. No account needed.",
		features: [
			"Full catalog browse",
			"News timeline",
			"3 searches/day",
			"5 AI chats/day",
			"5 library saves",
		],
		cta: "Start free",
		ctaHref: "/login",
		accent: false,
	},
	{
		name: "Pro",
		monthly: { price: 11, subtext: "$0.36/day" },
		yearly: { price: 99, subtext: "$0.27/day · save 25%" },
		description: "More search. More AI. Stack your tools.",
		features: [
			"Everything in Free",
			"100 searches/day — 33× more",
			"50 AI chats/day — 10× more",
			"Unlimited library saves",
			"Full comparisons (when V2 ships)",
			"Stack alerts (V2)",
		],
		cta: "Get Pro",
		ctaHref: "/login",
		accent: true,
	},
	{
		name: "Studio",
		monthly: { price: 33, subtext: "$1.09/day" },
		yearly: { price: 299, subtext: "$0.82/day · save 24%" },
		description: "Pro plus API access and advanced filters.",
		features: [
			"Everything in Pro",
			"500 searches/day — 5× Pro",
			"200 AI chats/day — 4× Pro",
			"API access",
			"Advanced filters and exports",
			"Early access to new directories",
		],
		cta: "Get Studio",
		ctaHref: "/login",
		accent: false,
	},
] as const;

const TIER_ORDER: Record<string, number> = { free: 0, pro: 1, lifetime: 1, studio: 2 };
const TIER_KEY: Record<string, string> = { Free: "free", Pro: "pro", Studio: "studio" };

function tierCta(tierName: string, userTier: string | null): { label: string; disabled: boolean } {
	if (!userTier) return { label: TIERS.find((t) => t.name === tierName)?.cta ?? "Get started", disabled: false };
	const cardOrder = TIER_ORDER[TIER_KEY[tierName] ?? ""] ?? 0;
	const userOrder = TIER_ORDER[userTier] ?? 0;
	if (cardOrder === userOrder) return { label: "Current plan", disabled: true };
	if (cardOrder > userOrder) return { label: "Upgrade", disabled: false };
	return { label: "Downgrade", disabled: false };
}

function PricingPage() {
	const { count, userTier } = Route.useLoaderData();
	const remaining = 500 - count;
	const [billing, setBilling] = useState<"monthly" | "yearly">("yearly");
	const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);

	async function handleCheckout(tier: Tier, period: "monthly" | "yearly") {
		const key = `${tier}-${period}`;
		setCheckoutLoading(key);
		try {
			const { url } = await createCheckoutFn({ data: { tier, period } });
			window.location.href = url;
		} catch {
			setCheckoutLoading(null);
		}
	}

	return (
		<div className="container mx-auto max-w-5xl px-4 py-12">
			<div className="mb-10 text-center">
				<PageHeader
					subtitle="The catalog is always free. Pro unlocks everything else."
					title="Start free. Upgrade when it clicks."
				/>
			</div>

			{/* Billing toggle */}
			<div className="mb-8 flex justify-center">
				<div className="inline-flex items-center gap-1">
					<Button
						onClick={() => setBilling("monthly")}
						size="sm"
						type="button"
						variant={billing === "monthly" ? "secondary" : "ghost"}
					>
						Monthly
					</Button>
					<Button
						onClick={() => setBilling("yearly")}
						size="sm"
						type="button"
						variant={billing === "yearly" ? "secondary" : "ghost"}
					>
						Yearly
						<Badge className="ml-1" variant="secondary">
							save ~25%
						</Badge>
					</Button>
				</div>
			</div>

			{/* Founding Lifetime banner */}
			{remaining > 0 && userTier !== "lifetime" && (
				<Card className="mb-8 text-center">
					<CardHeader>
						<CardTitle>Founding Lifetime</CardTitle>
						<CardDescription>$149 one-time · Pro-level limits (100 searches/day · 50 AI chats/day) · Founding badge</CardDescription>
					</CardHeader>
					<CardContent>
						<p className="mb-3 text-sm text-muted-foreground">
							Only{" "}
							<span className="text-foreground tabular-nums">{remaining}</span> of{" "}
							<span className="tabular-nums">500</span> spots left.
						</p>
						<Progress
							className="mb-4"
							value={Math.max(1, ((500 - remaining) / 500) * 100)}
						/>
						{userTier ? (
							<Button
								disabled={checkoutLoading === "lifetime-yearly"}
								onClick={() => handleCheckout("lifetime", "yearly")}
								type="button"
							>
								{checkoutLoading === "lifetime-yearly" ? "Redirecting…" : "Claim lifetime access"}
							</Button>
						) : (
							<a className={buttonVariants()} href="/login?redirect=/pricing">
								Claim lifetime access
							</a>
						)}
					</CardContent>
				</Card>
			)}

			{/* Tier cards */}
			<div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
				{TIERS.map((tier) => {
					const priceData =
						billing === "monthly" ? tier.monthly : tier.yearly;
					const periodLabel =
						tier.name === "Free"
							? ""
							: billing === "monthly"
								? "/mo"
								: "/yr";
					const cta = tierCta(tier.name, userTier);

					return (
						<Card className={tier.accent ? "border border-foreground/30 ring-2 ring-foreground/10" : ""} key={tier.name}>
							<CardHeader>
								<CardTitle>{tier.name}</CardTitle>
								<CardDescription>{tier.description}</CardDescription>
							</CardHeader>
							<CardContent>
								<div className="mb-4 flex items-baseline gap-1">
									<span className="font-medium text-2xl text-foreground">$</span>
									<span className="font-medium text-2xl text-foreground tabular-nums">
										<SlidingNumber value={priceData.price} />
									</span>
									{periodLabel && (
										<span className="text-sm text-muted-foreground">
											{periodLabel}
										</span>
									)}
								</div>
								{priceData.subtext && (
									<p className="mb-4 text-muted-foreground text-xs tabular-nums">
										{priceData.subtext}
									</p>
								)}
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
								{cta.disabled ? (
									<Button
										variant="secondary"
										size="sm"
										className="w-full justify-center cursor-default"
										disabled
										type="button"
									>
										{cta.label}
									</Button>
								) : userTier && tier.name !== "Free" ? (
									(() => {
										const tierKey = TIER_KEY[tier.name] as Tier;
										const loadingKey = `${tierKey}-${billing}`;
										return (
											<Button
												variant={tier.accent ? "default" : "outline"}
												size="sm"
												className="w-full justify-center"
												disabled={checkoutLoading === loadingKey}
												onClick={() => handleCheckout(tierKey, billing)}
												type="button"
											>
												{checkoutLoading === loadingKey ? "Redirecting…" : cta.label}
											</Button>
										);
									})()
								) : (
									<a
										className={buttonVariants({
											variant: tier.accent ? "default" : "outline",
											size: "sm",
											className: "w-full justify-center",
										})}
										href={tier.name === "Free" ? "/login" : "/login?redirect=/pricing"}
									>
										{cta.label}
									</a>
								)}
							</CardFooter>
						</Card>
					);
				})}
			</div>

			{/* Project Pack */}
			<Card className="mb-8">
				<CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<p className="mb-1 font-medium text-sm text-foreground">Project Pack</p>
						<p className="text-muted-foreground text-xs">$19 one-time · 30 days of Pro · No auto-renew · Good for project sprints.</p>
					</div>
					<a
						className={buttonVariants({ size: "sm" })}
						href="/login?redirect=/pricing"
					>
						Buy now
					</a>
				</CardContent>
			</Card>

			{/* Value callout */}
			<p className="mb-8 text-center text-sm text-muted-foreground">
				Unlimited semantic search, personal library, and more from{" "}
				<span className="tabular-nums text-foreground">S$0.27/day</span>.
			</p>

			{/* FAQ */}
			<section>
				<h2 className="mb-4 font-medium text-base text-foreground">
					Common questions
				</h2>
				<div className="space-y-3">
					{[
						{
							q: "Monthly vs yearly: what's the difference?",
							a: "Same features either way. Yearly saves ~25% and covers server costs more predictably. Monthly is flexible with no long-term commitment.",
						},
						{
							q: "What is the refund policy?",
							a: "Full refund within 7 days, no questions asked. Email hello@updatenight.com.",
						},
						{
							q: "Will the catalog ever go behind a paywall?",
							a: "No. The catalog and news timeline are always free and public. The paywall is on the experience layer: search beyond 3/day, AI chats beyond 5/day, unlimited saves, and future features.",
						},
						{
							q: "Can I cancel any time?",
							a: "Yes. Cancel from your account page. Access continues until the end of the billing period.",
						},
						{
							q: "Do I need an account to browse?",
							a: "No. The catalog is fully public. You need an account only to save entries, use semantic search beyond 3/day, or access Pro features.",
						},
					].map(({ q, a }) => (
						<Card key={q} size="sm">
							<CardContent>
								<p className="mb-1 font-medium text-sm text-foreground">{q}</p>
								<p className="text-muted-foreground text-sm leading-relaxed">{a}</p>
							</CardContent>
						</Card>
					))}
				</div>
			</section>
		</div>
	);
}
