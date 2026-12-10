import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
	LIFETIME_CAP,
	LIFETIME_SUMMARY,
	type PlanCta,
	PRICING_DESCRIPTION,
	PRICING_FAQ,
	PRICING_TIERS,
	PRO_FROM_PER_DAY,
	type PricingTier,
	planCta,
	YEARLY_SAVING_PERCENT,
} from "@updatenight/config/pricing-tiers";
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

type BillingPeriod = "monthly" | "yearly";
type CheckoutHandler = (tier: Tier, period: BillingPeriod) => void;

const createCheckoutFn = createServerFn({ method: "POST" })
	.inputValidator((data: { tier: Tier; period: BillingPeriod }) => data)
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
				count: lifetimeCount as number | null,
				userTier: (sub?.tier ?? null) as string | null,
			};
		} catch {
			// Hide the limited offer when its live inventory is unavailable.
			return { count: null, userTier: null };
		}
	});

export const Route = createFileRoute("/pricing")({
	loader: () => fetchPricingData(),
	head: () => ({
		meta: [
			{ title: "Pricing — Update Night" },
			{ name: "description", content: PRICING_DESCRIPTION },
		],
	}),
	component: PricingPage,
});

interface TierCtaButtonProps {
	billing: BillingPeriod;
	checkoutLoading: string | null;
	cta: PlanCta;
	onCheckout: CheckoutHandler;
	tier: PricingTier;
	userTier: string | null;
}

function TierCtaButton({
	billing,
	checkoutLoading,
	cta,
	onCheckout,
	tier,
	userTier,
}: TierCtaButtonProps) {
	if (cta.disabled) {
		return (
			<Button
				className="w-full cursor-default justify-center"
				disabled
				size="sm"
				type="button"
				variant="secondary"
			>
				{cta.label}
			</Button>
		);
	}
	if (userTier && tier.key !== "free") {
		const loadingKey = `${tier.key}-${billing}`;
		return (
			<Button
				className="w-full justify-center"
				disabled={checkoutLoading === loadingKey}
				onClick={() => onCheckout(tier.key, billing)}
				size="sm"
				type="button"
				variant={tier.accent ? "default" : "outline"}
			>
				{checkoutLoading === loadingKey ? "Redirecting…" : cta.label}
			</Button>
		);
	}
	return (
		<a
			className={buttonVariants({
				variant: tier.accent ? "default" : "outline",
				size: "sm",
				className: "w-full justify-center",
			})}
			href={tier.key === "free" ? "/login" : "/login?redirect=/pricing"}
		>
			{cta.label}
		</a>
	);
}

interface TierCardProps {
	billing: BillingPeriod;
	checkoutLoading: string | null;
	onCheckout: CheckoutHandler;
	tier: PricingTier;
	userTier: string | null;
}

function TierCard({
	billing,
	checkoutLoading,
	onCheckout,
	tier,
	userTier,
}: TierCardProps) {
	const priceData = billing === "monthly" ? tier.monthly : tier.yearly;
	let periodLabel = "";
	if (tier.key !== "free") {
		periodLabel = billing === "monthly" ? "/mo" : "/yr";
	}

	return (
		<Card
			className={
				tier.accent
					? "border border-foreground/30 ring-2 ring-foreground/10"
					: ""
			}
		>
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
						<span className="text-muted-foreground text-sm">{periodLabel}</span>
					)}
				</div>
				{priceData.subtext && (
					<p className="mb-4 text-muted-foreground text-xs tabular-nums">
						{priceData.subtext}
					</p>
				)}
				<ul className="space-y-1.5">
					{tier.features.map((feature) => (
						<li
							className="flex items-start gap-2 text-muted-foreground text-xs"
							key={feature}
						>
							<Check className="mt-0.5 size-3 shrink-0 text-foreground" />
							{feature}
						</li>
					))}
				</ul>
			</CardContent>
			<CardFooter>
				<TierCtaButton
					billing={billing}
					checkoutLoading={checkoutLoading}
					cta={planCta(tier, userTier)}
					onCheckout={onCheckout}
					tier={tier}
					userTier={userTier}
				/>
			</CardFooter>
		</Card>
	);
}

interface LifetimeBannerProps {
	checkoutLoading: string | null;
	onCheckout: CheckoutHandler;
	remaining: number;
	userTier: string | null;
}

function LifetimeBanner({
	checkoutLoading,
	onCheckout,
	remaining,
	userTier,
}: LifetimeBannerProps) {
	return (
		<Card className="mb-8 text-center">
			<CardHeader>
				<CardTitle>Founding Lifetime</CardTitle>
				<CardDescription>{LIFETIME_SUMMARY}</CardDescription>
			</CardHeader>
			<CardContent>
				<p className="mb-3 text-muted-foreground text-sm">
					Only <span className="text-foreground tabular-nums">{remaining}</span>{" "}
					of <span className="tabular-nums">{LIFETIME_CAP}</span> spots left.
				</p>
				<Progress
					className="mb-4"
					value={Math.max(1, ((LIFETIME_CAP - remaining) / LIFETIME_CAP) * 100)}
				/>
				{userTier ? (
					<Button
						disabled={checkoutLoading === "lifetime-yearly"}
						onClick={() => onCheckout("lifetime", "yearly")}
						type="button"
					>
						{checkoutLoading === "lifetime-yearly"
							? "Redirecting…"
							: "Claim lifetime access"}
					</Button>
				) : (
					<a className={buttonVariants()} href="/login?redirect=/pricing">
						Claim lifetime access
					</a>
				)}
			</CardContent>
		</Card>
	);
}

function PricingFaq() {
	return (
		<section>
			<h2 className="mb-4 font-medium text-base text-foreground">
				Common questions
			</h2>
			<div className="space-y-3">
				{PRICING_FAQ.map(({ q, a }) => (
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
		</section>
	);
}

function PricingPage() {
	const { count, userTier } = Route.useLoaderData();
	const remaining = count === null ? null : Math.max(0, LIFETIME_CAP - count);
	const [billing, setBilling] = useState<BillingPeriod>("yearly");
	const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);

	async function handleCheckout(tier: Tier, period: BillingPeriod) {
		setCheckoutLoading(`${tier}-${period}`);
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
							save {YEARLY_SAVING_PERCENT}%
						</Badge>
					</Button>
				</div>
			</div>

			{remaining !== null && remaining > 0 && userTier !== "lifetime" && (
				<LifetimeBanner
					checkoutLoading={checkoutLoading}
					onCheckout={handleCheckout}
					remaining={remaining}
					userTier={userTier}
				/>
			)}

			<div className="mx-auto mb-8 grid max-w-3xl grid-cols-1 gap-4 md:grid-cols-2">
				{PRICING_TIERS.map((tier) => (
					<TierCard
						billing={billing}
						checkoutLoading={checkoutLoading}
						key={tier.key}
						onCheckout={handleCheckout}
						tier={tier}
						userTier={userTier}
					/>
				))}
			</div>

			<p className="mb-8 text-center text-muted-foreground text-sm">
				Pro starts at{" "}
				<span className="text-foreground tabular-nums">
					US{PRO_FROM_PER_DAY}
				</span>
				, billed yearly.
			</p>

			<PricingFaq />
		</div>
	);
}
