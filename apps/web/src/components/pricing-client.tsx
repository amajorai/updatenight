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
import { cn } from "@updatenight/ui/lib/utils";
import { Check } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import {
	PANEL_ACTION,
	PANEL_ACTION_SOLID,
	pillClass,
} from "@/src/components/gallery/gallery-classes";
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

/** A card of this page: a soft frame, no line around it. */
const PLAN_CARD = "bg-frame ring-0";

/** An action of a card, as high on a phone as a finger needs. */
const planAction = (solid: boolean, className?: string) =>
	cn(
		solid ? PANEL_ACTION_SOLID : PANEL_ACTION,
		"cursor-pointer pointer-coarse:h-11",
		className
	);

/** One choice of the Monthly and Yearly switch. */
const periodClass = (on: boolean) =>
	pillClass(
		on,
		cn(
			"cursor-pointer font-medium pointer-coarse:h-11",
			!on && "bg-transparent"
		)
	);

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
			<button className={planAction(false, "w-full")} disabled type="button">
				{cta.label}
			</button>
		);
	}
	if (href === null) {
		return (
			<button
				className={planAction(accent, "w-full")}
				disabled={checkoutLoading === loadingKey}
				onClick={() => onCheckout(tierKey, billing)}
				type="button"
			>
				{checkoutLoading === loadingKey ? "Redirecting…" : cta.label}
			</button>
		);
	}
	return (
		<Link className={planAction(accent, "w-full")} href={href}>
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
		<Card className={cn(PLAN_CARD, tier.accent && "bg-frame-hover")}>
			<CardHeader>
				<CardTitle>{tier.name}</CardTitle>
				<CardDescription>{tier.description}</CardDescription>
			</CardHeader>
			<CardContent>
				<div className="mb-4 flex items-baseline gap-1">
					<span className="inline-flex items-baseline font-medium text-2xl text-foreground tabular-nums">
						$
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
		<Card className={cn(PLAN_CARD, "mb-8 text-center")}>
			<CardHeader>
				<CardTitle>Founding Lifetime</CardTitle>
				<CardDescription className="text-balance">
					{LIFETIME_SUMMARY}
					{discordGroup && ` · ${DISCORD_PERK}`}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<p className="mb-3 text-muted-foreground text-sm">
					Only <span className="text-foreground tabular-nums">{remaining}</span>{" "}
					of <span className="tabular-nums">{LIFETIME_CAP}</span> spots left.
				</p>
				{/* No bar while nobody has a spot: it would be an empty line. */}
				{remaining < LIFETIME_CAP && (
					<Progress
						aria-label="Lifetime spots taken"
						className="mb-4"
						value={Math.max(
							1,
							((LIFETIME_CAP - remaining) / LIFETIME_CAP) * 100
						)}
					/>
				)}
				{signedIn ? (
					<button
						className={planAction(true)}
						disabled={checkoutLoading === "lifetime-yearly"}
						onClick={() => onCheckout("lifetime", "yearly")}
						type="button"
					>
						{checkoutLoading === "lifetime-yearly"
							? "Redirecting…"
							: "Claim lifetime access"}
					</button>
				) : (
					<Link className={planAction(true)} href="/login?redirect=/pricing">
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
				<div className="inline-flex items-center rounded-full bg-frame p-1">
					<button
						aria-pressed={billing === "monthly"}
						className={periodClass(billing === "monthly")}
						onClick={() => setBilling("monthly")}
						type="button"
					>
						Monthly
					</button>
					<button
						aria-pressed={billing === "yearly"}
						className={periodClass(billing === "yearly")}
						onClick={() => setBilling("yearly")}
						type="button"
					>
						Yearly
						<span className="font-normal opacity-75">
							save {YEARLY_SAVING_PERCENT}%
						</span>
					</button>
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
