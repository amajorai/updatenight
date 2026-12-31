"use client";

import {
	LIFETIME_CAP,
	LIFETIME_SUMMARY,
	type PlanCta,
	PRICING_TIERS,
	PRO_FROM_PER_DAY,
	type PricingTier,
	planCta,
	planCtaHref,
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
import Link from "next/link";
import { useCallback, useState } from "react";
import { ConnectionNotice } from "@/src/components/offline/offline-indicator";
import { PricingFaq } from "@/src/components/pricing-faq";
import { usePageRestored } from "@/src/hooks/use-page-restored";
import {
	checkoutProblem,
	createTierCheckout,
	isSoldOut,
} from "@/src/lib/pricing-actions";

/** The perk line of Pro and Lifetime, shown only while the group is on. */
const DISCORD_PERK = "Private Discord group";

interface PricingClientProps {
	count: number | null;
	/** Whether Pro includes the private Discord group on this server. */
	discordGroup: boolean;
	/** A visitor signs in first; a member goes to the checkout. */
	signedIn: boolean;
	/** Null for a visitor, and for a member whose plan is not known or ended. */
	userTier: "free" | "pro" | "studio" | "lifetime" | null;
}

interface TierCtaButtonProps {
	accent: boolean;
	billing: "monthly" | "yearly";
	checkoutLoading: string | null;
	cta: PlanCta;
	/** Where the button leads, or null when it starts the checkout. */
	href: string | null;
	loadingKey: string;
	onCheckout: (tier: Tier, period: "monthly" | "yearly") => void;
	tierKey: Tier;
}

function TierCtaButton({
	accent,
	billing,
	checkoutLoading,
	cta,
	href,
	loadingKey,
	tierKey,
	onCheckout,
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
	if (href === null) {
		return (
			<Button
				className="w-full justify-center"
				disabled={checkoutLoading === loadingKey}
				onClick={() => onCheckout(tierKey, billing)}
				size="sm"
				type="button"
				variant={accent ? "default" : "outline"}
			>
				{checkoutLoading === loadingKey ? "Redirecting…" : cta.label}
			</Button>
		);
	}
	return (
		<Link
			className={buttonVariants({
				variant: accent ? "default" : "outline",
				size: "sm",
				className: "w-full justify-center",
			})}
			href={href}
		>
			{cta.label}
		</Link>
	);
}

interface TierCardProps {
	billing: "monthly" | "yearly";
	checkoutLoading: string | null;
	discordGroup: boolean;
	onCheckout: (tier: Tier, period: "monthly" | "yearly") => void;
	signedIn: boolean;
	tier: PricingTier;
	userTier: string | null;
}

function TierCard({
	billing,
	checkoutLoading,
	discordGroup,
	onCheckout,
	signedIn,
	tier,
	userTier,
}: TierCardProps) {
	const priceData = billing === "monthly" ? tier.monthly : tier.yearly;
	let periodLabel = "";
	if (tier.name !== "Free") {
		periodLabel = billing === "monthly" ? "/mo" : "/yr";
	}
	const cta = planCta(tier, userTier);
	const features =
		discordGroup && tier.key === "pro"
			? [...tier.features, DISCORD_PERK]
			: tier.features;
	const tierKey: Tier = tier.key;
	const loadingKey = `${tierKey}-${billing}`;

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
					{features.map((f) => (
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
				<TierCtaButton
					accent={tier.accent}
					billing={billing}
					checkoutLoading={checkoutLoading}
					cta={cta}
					href={planCtaHref(tier, userTier, signedIn)}
					loadingKey={loadingKey}
					onCheckout={onCheckout}
					tierKey={tierKey}
				/>
			</CardFooter>
		</Card>
	);
}

interface LifetimeBannerProps {
	checkoutLoading: string | null;
	discordGroup: boolean;
	onCheckout: (tier: Tier, period: "monthly" | "yearly") => void;
	remaining: number;
	signedIn: boolean;
}

function LifetimeBanner({
	checkoutLoading,
	discordGroup,
	onCheckout,
	remaining,
	signedIn,
}: LifetimeBannerProps) {
	return (
		<Card className="mb-8 text-center">
			<CardHeader>
				<CardTitle>Founding Lifetime</CardTitle>
				<CardDescription>
					{LIFETIME_SUMMARY}
					{discordGroup && ` · ${DISCORD_PERK}`}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<p className="mb-3 text-muted-foreground text-sm">
					Only <span className="text-foreground tabular-nums">{remaining}</span>{" "}
					of <span className="tabular-nums">{LIFETIME_CAP}</span> spots left.
				</p>
				<Progress
					aria-label="Lifetime spots taken"
					className="mb-4"
					value={Math.max(1, ((LIFETIME_CAP - remaining) / LIFETIME_CAP) * 100)}
				/>
				{signedIn ? (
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
					<Link className={buttonVariants()} href="/login?redirect=/pricing">
						Claim lifetime access
					</Link>
				)}
			</CardContent>
		</Card>
	);
}

export function PricingClient({
	count,
	discordGroup,
	signedIn,
	userTier,
}: PricingClientProps) {
	const [billing, setBilling] = useState<"monthly" | "yearly">("yearly");
	const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
	const [checkoutError, setCheckoutError] = useState<string | null>(null);
	const [lifetimeSoldOut, setLifetimeSoldOut] = useState(false);

	// Back from the checkout can show this page as it was left, still busy.
	usePageRestored(useCallback(() => setCheckoutLoading(null), []));

	const remaining =
		count === null || lifetimeSoldOut
			? null
			: Math.max(0, LIFETIME_CAP - count);

	async function handleCheckout(tier: Tier, period: "monthly" | "yearly") {
		const key = `${tier}-${period}`;
		setCheckoutLoading(key);
		setCheckoutError(null);
		try {
			window.location.href = await createTierCheckout(tier, period);
		} catch (error) {
			setCheckoutError(checkoutProblem(error));
			if (isSoldOut(error)) {
				setLifetimeSoldOut(true);
			}
			setCheckoutLoading(null);
		}
	}

	return (
		<>
			<div className="mb-8 flex justify-center">
				<div className="inline-flex items-center gap-1">
					<Button
						aria-pressed={billing === "monthly"}
						onClick={() => setBilling("monthly")}
						size="sm"
						type="button"
						variant={billing === "monthly" ? "secondary" : "ghost"}
					>
						Monthly
					</Button>
					<Button
						aria-pressed={billing === "yearly"}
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

			<ConnectionNotice className="mx-auto mb-4 w-fit" what="Checkout" />

			{checkoutError && (
				<p className="mb-4 text-center text-destructive text-sm" role="alert">
					{checkoutError}
				</p>
			)}

			{remaining !== null && remaining > 0 && userTier !== "lifetime" && (
				<LifetimeBanner
					checkoutLoading={checkoutLoading}
					discordGroup={discordGroup}
					onCheckout={handleCheckout}
					remaining={remaining}
					signedIn={signedIn}
				/>
			)}

			<div className="mx-auto mb-8 grid max-w-3xl grid-cols-1 gap-4 md:grid-cols-2">
				{PRICING_TIERS.map((tier) => (
					<TierCard
						billing={billing}
						checkoutLoading={checkoutLoading}
						discordGroup={discordGroup}
						key={tier.name}
						onCheckout={handleCheckout}
						signedIn={signedIn}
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
		</>
	);
}
