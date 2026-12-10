"use client";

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
import { ConnectionNotice } from "@/src/components/offline/offline-indicator";
import { PricingFaq } from "@/src/components/pricing-faq";
import { connectionMessage } from "@/src/lib/offline/online";
import {
	createProjectPackCheckout,
	createTierCheckout,
} from "@/src/lib/pricing-actions";
import {
	LIFETIME_CAP,
	LIFETIME_SUMMARY,
	PRICING_TIERS,
	PRO_FROM_PER_DAY,
	type PricingTier,
	YEARLY_SAVING_PERCENT,
} from "@/src/lib/pricing-tiers";

// Studio is no longer sold, but people who kept it still rank above Pro.
const TIER_ORDER: Record<string, number> = {
	free: 0,
	pro: 1,
	lifetime: 1,
	studio: 2,
};

function tierCta(
	tier: PricingTier,
	userTier: string | null
): { label: string; disabled: boolean } {
	if (!userTier) {
		return { label: tier.cta, disabled: false };
	}
	const cardOrder = TIER_ORDER[tier.key] ?? 0;
	const userOrder = TIER_ORDER[userTier] ?? 0;
	if (cardOrder === userOrder) {
		return { label: "Current plan", disabled: true };
	}
	if (cardOrder > userOrder) {
		return { label: "Upgrade", disabled: false };
	}
	return { label: "Downgrade", disabled: false };
}

interface PricingClientProps {
	count: number | null;
	isAuthenticated: boolean;
	projectPackAvailable: boolean;
	userTier: "free" | "pro" | "studio" | "lifetime" | null;
}

interface TierCtaButtonProps {
	accent: boolean;
	billing: "monthly" | "yearly";
	checkoutLoading: string | null;
	cta: { label: string; disabled: boolean };
	loadingKey: string;
	onCheckout: (tier: Tier, period: "monthly" | "yearly") => void;
	tierKey: Tier;
	tierName: string;
	userTier: string | null;
}

function TierCtaButton({
	accent,
	billing,
	checkoutLoading,
	cta,
	loadingKey,
	tierKey,
	tierName,
	userTier,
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
	if (userTier && tierName !== "Free") {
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
		<a
			className={buttonVariants({
				variant: accent ? "default" : "outline",
				size: "sm",
				className: "w-full justify-center",
			})}
			href={tierName === "Free" ? "/login" : "/login?redirect=/pricing"}
		>
			{cta.label}
		</a>
	);
}

interface TierCardProps {
	billing: "monthly" | "yearly";
	checkoutLoading: string | null;
	onCheckout: (tier: Tier, period: "monthly" | "yearly") => void;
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
	if (tier.name !== "Free") {
		periodLabel = billing === "monthly" ? "/mo" : "/yr";
	}
	const cta = tierCta(tier, userTier);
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
				<TierCtaButton
					accent={tier.accent}
					billing={billing}
					checkoutLoading={checkoutLoading}
					cta={cta}
					loadingKey={loadingKey}
					onCheckout={onCheckout}
					tierKey={tierKey}
					tierName={tier.name}
					userTier={userTier}
				/>
			</CardFooter>
		</Card>
	);
}

interface LifetimeBannerProps {
	checkoutLoading: string | null;
	onCheckout: (tier: Tier, period: "monthly" | "yearly") => void;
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

interface ProjectPackActionProps {
	checkoutLoading: string | null;
	isAuthenticated: boolean;
	onCheckout: () => void;
	userTier: string | null;
}

function ProjectPackAction({
	checkoutLoading,
	isAuthenticated,
	onCheckout,
	userTier,
}: ProjectPackActionProps) {
	if (!isAuthenticated) {
		return (
			<a
				className={buttonVariants({ size: "sm" })}
				href="/login?redirect=/pricing"
			>
				Sign in to buy
			</a>
		);
	}

	if (userTier && userTier !== "free") {
		return (
			<Button disabled size="sm" type="button" variant="outline">
				Included with your plan
			</Button>
		);
	}

	return (
		<Button
			disabled={checkoutLoading === "project-pack"}
			onClick={onCheckout}
			size="sm"
			type="button"
		>
			{checkoutLoading === "project-pack" ? "Redirecting…" : "Buy now"}
		</Button>
	);
}

export function PricingClient({
	count,
	isAuthenticated,
	projectPackAvailable,
	userTier,
}: PricingClientProps) {
	const remaining = count === null ? null : Math.max(0, LIFETIME_CAP - count);
	const [billing, setBilling] = useState<"monthly" | "yearly">("yearly");
	const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
	const [checkoutError, setCheckoutError] = useState<string | null>(null);

	async function handleCheckout(tier: Tier, period: "monthly" | "yearly") {
		const key = `${tier}-${period}`;
		setCheckoutLoading(key);
		setCheckoutError(null);
		try {
			const result = await createTierCheckout(tier, period);
			if (!result.url) {
				throw new Error("Checkout response did not include a URL.");
			}
			window.location.href = result.url;
		} catch {
			setCheckoutError(
				connectionMessage("Checkout could not start. Please try again.")
			);
			setCheckoutLoading(null);
		}
	}

	async function handleProjectPackCheckout() {
		setCheckoutLoading("project-pack");
		setCheckoutError(null);
		try {
			const result = await createProjectPackCheckout();
			if (!result.url) {
				throw new Error("Checkout response did not include a URL.");
			}
			window.location.href = result.url;
		} catch {
			setCheckoutError(
				connectionMessage("Checkout could not start. Please try again.")
			);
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
						key={tier.name}
						onCheckout={handleCheckout}
						tier={tier}
						userTier={userTier}
					/>
				))}
			</div>

			{projectPackAvailable && (
				<Card className="mb-8">
					<CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<p className="mb-1 font-medium text-foreground text-sm">
								Project Pack
							</p>
							<p className="text-muted-foreground text-xs">
								$19 one-time · 30 days of Pro · No auto-renew · Good for project
								sprints.
							</p>
						</div>
						<ProjectPackAction
							checkoutLoading={checkoutLoading}
							isAuthenticated={isAuthenticated}
							onCheckout={handleProjectPackCheckout}
							userTier={userTier}
						/>
					</CardContent>
				</Card>
			)}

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
