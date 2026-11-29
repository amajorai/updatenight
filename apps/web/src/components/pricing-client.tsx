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
import { Check } from "lucide-react";
import { useState } from "react";
import { ConnectionNotice } from "@/src/components/offline/offline-indicator";
import { SlidingNumber } from "@/src/components/sliding-number";
import { connectionMessage } from "@/src/lib/offline/online";
import {
	createProjectPackCheckout,
	createTierCheckout,
} from "@/src/lib/pricing-actions";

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
		accent: false,
	},
	{
		name: "Pro",
		monthly: { price: 11, subtext: "$0.36/day" },
		yearly: { price: 99, subtext: "$0.27/day · save 25%" },
		description: "More search. More AI. Stack your tools.",
		features: [
			"Everything in Free",
			"100 searches/day (33x Free)",
			"50 AI chats/day (10x Free)",
			"Unlimited library saves",
			"Full comparisons (when V2 ships)",
			"Stack alerts (V2)",
		],
		cta: "Get Pro",
		accent: true,
	},
	{
		name: "Studio",
		monthly: { price: 33, subtext: "$1.09/day" },
		yearly: { price: 299, subtext: "$0.82/day · save 24%" },
		description: "Pro plus API access and advanced filters.",
		features: [
			"Everything in Pro",
			"500 searches/day (5x Pro)",
			"200 AI chats/day (4x Pro)",
			"API access",
			"Advanced filters and exports",
			"Early access to new directories",
		],
		cta: "Get Studio",
		accent: false,
	},
] as const;

const TIER_ORDER: Record<string, number> = {
	free: 0,
	pro: 1,
	lifetime: 1,
	studio: 2,
};
const TIER_KEY: Record<string, string> = {
	Free: "free",
	Pro: "pro",
	Studio: "studio",
};

const FAQ = [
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
] as const;

function tierCta(
	tierName: string,
	userTier: string | null
): { label: string; disabled: boolean } {
	if (!userTier) {
		return {
			label: TIERS.find((t) => t.name === tierName)?.cta ?? "Get started",
			disabled: false,
		};
	}
	const cardOrder = TIER_ORDER[TIER_KEY[tierName] ?? ""] ?? 0;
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
	tier: (typeof TIERS)[number];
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
	const cta = tierCta(tier.name, userTier);
	const tierKey = TIER_KEY[tier.name] as Tier;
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
				<CardDescription>
					$149 one-time · Pro-level limits (100 searches/day · 50 AI chats/day)
					· Founding badge
				</CardDescription>
			</CardHeader>
			<CardContent>
				<p className="mb-3 text-muted-foreground text-sm">
					Only <span className="text-foreground tabular-nums">{remaining}</span>{" "}
					of <span className="tabular-nums">500</span> spots left.
				</p>
				<Progress
					className="mb-4"
					value={Math.max(1, ((500 - remaining) / 500) * 100)}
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
	const remaining = count === null ? null : Math.max(0, 500 - count);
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
							save ~25%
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

			<div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
				{TIERS.map((tier) => (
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
				Unlimited semantic search, personal library, and more from{" "}
				<span className="text-foreground tabular-nums">S$0.27/day</span>.
			</p>

			<section>
				<h2 className="mb-4 font-medium text-base text-foreground">
					Common questions
				</h2>
				<div className="space-y-3">
					{FAQ.map(({ q, a }) => (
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
		</>
	);
}
