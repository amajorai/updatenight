"use client";

import { DEAL_SLOT_SGD_ENABLED } from "@updatenight/config/deals";
import { cn } from "@updatenight/ui/lib/utils";
import { Check } from "lucide-react";
import { type CSSProperties, useState } from "react";
import { countryName, HERO_SLOTS_PER_COUNTRY } from "@/src/lib/deals";
import { formatPrice } from "./prices";
import type { DealCurrency, DealTier } from "./types";

interface Tier {
	cta: string;
	hue: number | null;
	id: DealTier;
	name: string;
	per: string;
	points: (ctx: { country: string; heroLeft: number }) => string[];
}

const TIERS: Tier[] = [
	{
		id: "free",
		name: "Free listing",
		per: "per deal",
		hue: null,
		cta: "List a deal",
		points: () => [
			"Listed for the whole sale",
			"Shown in the countries you pick",
			"We check it within a day",
		],
	},
	{
		id: "featured",
		name: "Featured deal",
		per: "per sale",
		hue: 72,
		cta: "Get featured",
		points: () => [
			"Top of your category in each of your countries",
			"Featured badge on your ticket",
			"Above every free deal until the sale ends",
		],
	},
	{
		id: "hero",
		name: "Campaign hero",
		per: "per sale",
		hue: 320.6,
		cta: "Book a banner",
		points: ({ country, heroLeft }) => [
			"A big banner right under the campaign poster",
			"In the campaign email too",
			`Only ${HERO_SLOTS_PER_COUNTRY} per country. ${heroLeft} left in ${countryName(country)}`,
		],
	},
	{
		id: "pass",
		name: "Deal Pass",
		per: "per year",
		hue: 202.9,
		cta: "Get the pass",
		points: () => [
			"Featured in every sale this year",
			"Verified badge and click stats",
			"First invite to each new sale",
		],
	},
];

type Highlight = "card" | "hero" | "none";

function heroRowFill(highlight: Highlight, i: number): string {
	if (highlight !== "hero") {
		return "fill-foreground/[0.06]";
	}
	return i === 0 ? "un-tier-fill" : "fill-foreground/[0.1]";
}

function cardFill(highlight: Highlight, tier: DealTier, i: number): string {
	if (highlight === "card" && i === 0) {
		return "un-tier-fill";
	}
	if (tier === "free" && i === 4) {
		return "fill-foreground/[0.08] stroke-foreground/50";
	}
	return "fill-foreground/[0.07]";
}

function tierHighlight(tier: DealTier): Highlight {
	if (tier === "featured") {
		return "card";
	}
	if (tier === "hero") {
		return "hero";
	}
	return "none";
}

/** Where the slot sits on the page, as a tiny map. */
function PlacementMap({ tier }: { tier: DealTier }) {
	const page = (
		x: number,
		scale: number,
		highlight: Highlight,
		key?: number
	) => (
		<g key={key} transform={`translate(${x} 0) scale(${scale})`}>
			<rect
				className="fill-foreground/[0.04] stroke-foreground/15"
				height="78"
				rx="6"
				width="130"
				x="1"
				y="1"
			/>
			<rect
				className="fill-foreground/[0.14]"
				height="17"
				rx="3"
				width="118"
				x="7"
				y="7"
			/>
			{[0, 1, 2].map((i) => (
				<rect
					className={heroRowFill(highlight, i)}
					height="9"
					key={`h${i}`}
					rx="2"
					width="36"
					x={9 + i * 39}
					y="27"
				/>
			))}
			{[0, 1, 2, 3, 4, 5].map((i) => (
				<rect
					className={cardFill(highlight, tier, i)}
					height="15"
					key={`c${i}`}
					rx="2.5"
					strokeWidth="1"
					width="36"
					x={9 + (i % 3) * 39}
					y={41 + Math.floor(i / 3) * 18}
				/>
			))}
		</g>
	);
	return (
		<svg
			aria-hidden="true"
			className="h-[84px] w-full"
			preserveAspectRatio="xMinYMid meet"
			viewBox="0 0 230 80"
		>
			{tier === "pass"
				? [0, 1, 2, 3].map((i) => page(i * 50, 0.58, "card", i))
				: page(0, 1, tierHighlight(tier))}
			{tier === "pass" && (
				<text
					className="fill-foreground/45 font-medium text-[10px]"
					x="2"
					y="66"
				>
					CNY · 11.11 · BFCM · 12.12
				</text>
			)}
		</svg>
	);
}

/** Name, price, badge and points of one tier, shared by both modes. */
function TierBody({
	chosen,
	country,
	currency,
	heroLeft,
	select,
	tier,
}: {
	chosen: boolean;
	country: string;
	currency: DealCurrency;
	heroLeft: number;
	select: boolean;
	tier: Tier;
}) {
	return (
		<>
			<div className="flex items-start justify-between gap-2">
				<div>
					<p
						className={cn(
							"font-semibold text-[15px]",
							tier.hue === null ? "text-foreground" : "un-tier-ink"
						)}
					>
						{tier.name}
					</p>
					<p className="mt-1 flex items-baseline gap-1.5">
						<span className="un-display text-[40px] text-foreground leading-none">
							{formatPrice(tier.id, currency)}
						</span>
						{tier.id !== "free" && (
							<span className="text-[13px] text-foreground/60">{tier.per}</span>
						)}
					</p>
				</div>
				{tier.id === "pass" && (
					<span className="un-seal rounded-full px-2.5 py-1 font-semibold text-[11px] uppercase tracking-wider">
						Best value
					</span>
				)}
				{select && (
					<span
						aria-hidden="true"
						className={cn(
							"mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
							chosen
								? "border-foreground bg-foreground text-background"
								: "border-foreground/25"
						)}
					>
						{chosen && <Check className="size-3" strokeWidth={3} />}
					</span>
				)}
			</div>
			{!select && <PlacementMap tier={tier.id} />}
			<ul className="flex flex-col gap-1.5">
				{tier.points({ country, heroLeft }).map((point) => (
					<li
						className="flex gap-2 text-[13.5px] text-foreground/70 leading-snug"
						key={point}
					>
						<span
							aria-hidden="true"
							className={cn(
								"mt-[7px] size-1.5 shrink-0 rounded-full",
								tier.hue === null ? "bg-foreground/30" : "un-pricing-dot"
							)}
						/>
						{point}
					</li>
				))}
			</ul>
		</>
	);
}

/**
 * Free listing, Featured, Campaign hero and Deal Pass.
 * `mode="display"` is the block on /deals; `mode="select"` is the radio group
 * in the submit form.
 */
export function DealsPricing({
	country = "SG",
	currency: initialCurrency = "USD",
	heroLeft = HERO_SLOTS_PER_COUNTRY,
	hrefFor = (tier) => `/deals/submit?tier=${tier}`,
	mode = "display",
	onChange,
	value,
}: {
	country?: string;
	currency?: DealCurrency;
	heroLeft?: number;
	hrefFor?: (tier: DealTier) => string;
	mode?: "display" | "select";
	onChange?: (tier: DealTier, currency: DealCurrency) => void;
	value?: DealTier;
}) {
	const [currency, setCurrency] = useState<DealCurrency>(initialCurrency);
	const select = mode === "select";

	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center justify-between gap-3">
				<p className="text-[13.5px] text-foreground/60">
					{select
						? "Optional. You can upgrade later from the link in your email."
						: "Listing is free. Pay only for a better spot."}
				</p>
				{DEAL_SLOT_SGD_ENABLED && (
					<fieldset className="m-0 flex min-w-0 shrink-0 rounded-full border-0 bg-foreground/[0.06] p-0.5">
						<legend className="sr-only">Currency</legend>
						{(["USD", "SGD"] as const).map((c) => (
							<button
								aria-pressed={currency === c}
								className={cn(
									"rounded-full px-3 py-1 font-medium text-[12.5px] transition-colors",
									currency === c
										? "bg-background text-foreground shadow-sm"
										: "text-foreground/60 hover:text-foreground"
								)}
								key={c}
								onClick={() => {
									setCurrency(c);
									if (value) {
										onChange?.(value, c);
									}
								}}
								type="button"
							>
								{c}
							</button>
						))}
					</fieldset>
				)}
			</div>

			<div
				className={cn(
					"grid gap-3",
					select ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-4"
				)}
				role={select ? "radiogroup" : undefined}
			>
				{TIERS.map((tier) => {
					const chosen = select && value === tier.id;
					const soldOut = tier.id === "hero" && heroLeft <= 0;
					const body = (
						<TierBody
							chosen={chosen}
							country={country}
							currency={currency}
							heroLeft={heroLeft}
							select={select}
							tier={tier}
						/>
					);
					const style = { "--h": tier.hue ?? 0 } as CSSProperties;
					if (select) {
						return (
							// biome-ignore lint/a11y/useSemanticElements: each option is a card with a price and a list; a native radio input cannot hold that content
							<button
								aria-checked={chosen}
								className={cn(
									"flex flex-col gap-3 rounded-2xl border p-4 text-left transition-colors",
									chosen
										? "border-foreground bg-foreground/[0.03]"
										: "border-border hover:border-foreground/30",
									soldOut && "pointer-events-none opacity-50"
								)}
								disabled={soldOut}
								key={tier.id}
								onClick={() => onChange?.(tier.id, currency)}
								role="radio"
								style={style}
								type="button"
							>
								{body}
							</button>
						);
					}
					return (
						<div
							className={cn(
								"flex flex-col gap-3 rounded-2xl border p-4",
								tier.id === "pass"
									? "border-foreground/25 bg-foreground/[0.025]"
									: "border-border/80"
							)}
							key={tier.id}
							style={style}
						>
							{body}
							<a
								className={cn(
									"mt-auto inline-flex h-10 items-center justify-center rounded-full font-medium text-[14px] transition-colors",
									tier.id === "pass" || tier.id === "featured"
										? "bg-foreground text-background hover:bg-foreground/85"
										: "bg-foreground/[0.07] text-foreground hover:bg-foreground/[0.12]",
									soldOut && "pointer-events-none opacity-50"
								)}
								href={hrefFor(tier.id)}
							>
								{soldOut ? "Sold out" : tier.cta}
							</a>
						</div>
					);
				})}
			</div>
		</div>
	);
}
