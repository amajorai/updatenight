"use client";

import { WORLDWIDE } from "@updatenight/types/deals";
import { useTimeZone } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, BadgeCheck, Check, Copy } from "lucide-react";
import { type CSSProperties, useState } from "react";
import { DealLink } from "@/src/components/deals/deal-link";
import { DealShare } from "@/src/components/deals/deal-share";
import {
	countryName,
	type DealView,
	dealAnchorId,
	dealMerchant,
} from "@/src/lib/deals";
import { CountryFlag, endsLabel, hueFor } from "./countries";

function Logo({
	hue,
	logo,
	name,
}: {
	hue: number;
	logo?: string;
	name: string;
}) {
	const frame =
		"grid size-10 shrink-0 place-items-center overflow-hidden rounded-[10px] ring-1 ring-foreground/8";
	if (logo) {
		return (
			<span className={cn(frame, "bg-white")}>
				{/* biome-ignore lint/performance/noImgElement: merchant logos come from many hosts */}
				<img
					alt=""
					className="size-full object-cover"
					height={40}
					loading="lazy"
					src={logo}
					width={40}
				/>
			</span>
		);
	}
	return (
		<span
			aria-hidden="true"
			className={cn(frame, "un-monogram font-semibold text-[17px]")}
			style={{ "--h": hue } as CSSProperties}
		>
			{name.charAt(0).toUpperCase()}
		</span>
	);
}

function Countries({ countries }: { countries: string[] }) {
	const codes = countries.map((code) => code.toUpperCase());
	if (codes.includes(WORLDWIDE) || codes.length === 0) {
		return (
			<span className="inline-flex items-center gap-1.5">
				<CountryFlag code={WORLDWIDE} size={16} />
				Worldwide
			</span>
		);
	}
	const shown = codes.slice(0, 3);
	const more = codes.length - shown.length;
	const names = codes.map(countryName).join(", ");
	return (
		<span className="inline-flex items-center gap-1" title={names}>
			<span className="sr-only">Valid in {names}</span>
			{shown.map((code) => (
				<CountryFlag code={code} key={code} size={16} />
			))}
			{codes.length === 1 && (
				<span aria-hidden="true" className="ml-0.5">
					{countryName(codes[0] ?? "")}
				</span>
			)}
			{more > 0 && (
				<span aria-hidden="true" className="ml-0.5 tabular-nums">
					+{more}
				</span>
			)}
		</span>
	);
}

function DiscountBig({ deal }: { deal: DealView }) {
	if (deal.discountPercent) {
		return (
			<span className="un-display un-deal-ink flex items-start leading-[0.8]">
				<span className="text-[52px]">{deal.discountPercent}</span>
				<span className="mt-0.5 flex flex-col text-[19px] leading-[0.9]">
					<span>%</span>
					<span className="font-semibold text-[11px] tracking-normal">OFF</span>
				</span>
			</span>
		);
	}
	// The model has no label for a deal without a percent (for example
	// "3 months free"); the headline carries the offer, the stub says Deal.
	return (
		<span className="un-display un-deal-ink text-[26px] leading-[0.92]">
			Deal
		</span>
	);
}

const URL_SCHEME = /^https?:\/\/(www\.)?/;
const TRAILING_SLASH = /\/$/;

function displayHost(url: string): string {
	return url.replace(URL_SCHEME, "").replace(TRAILING_SLASH, "");
}

/**
 * One deal, shaped like a ticket: the merchant and the offer on top, and a
 * tear-off stub with the discount and the code. Copying the code dips the
 * stub. `now` (ms) comes from the server so "Ends tomorrow" matches on the
 * first paint; `shareUrl` is the absolute URL of the deal's own page.
 */
export function DealCard({
	deal,
	now,
	shareUrl,
}: {
	deal: DealView;
	now: number;
	shareUrl: string;
}) {
	const [copied, setCopied] = useState(false);
	const merchant = dealMerchant(deal);
	const hue = hueFor(merchant.name);
	const { known, zone } = useTimeZone();
	const ends = endsLabel(deal.endsAt, new Date(now), zone);
	const featured = deal.featured !== "none";
	const code = deal.code;

	const copy = async () => {
		if (!code) {
			return;
		}
		try {
			await navigator.clipboard.writeText(code);
		} catch {
			// Clipboard can be blocked; the code is still on screen to read.
		}
		setCopied(true);
		setTimeout(() => setCopied(false), 1800);
	};

	return (
		<article
			className={cn(
				"un-ticket group/deal relative flex h-full flex-col rounded-2xl bg-card transition-transform duration-300 hover:-translate-y-0.5",
				featured
					? "un-ticket-featured"
					: "shadow-[inset_0_0_0_1px_var(--border)]"
			)}
			data-copied={copied}
			id={dealAnchorId(deal)}
			style={{ "--h": hue } as CSSProperties}
		>
			<div className="flex flex-1 flex-col gap-3 p-4 pb-5">
				<div className="flex items-start gap-3">
					<Logo hue={hue} logo={merchant.logo} name={merchant.name} />
					<div className="min-w-0 flex-1">
						<p className="flex items-center gap-1 truncate font-semibold text-[15px] text-foreground">
							<span className="truncate">{merchant.name}</span>
							{deal.featured === "pass" && (
								<BadgeCheck
									aria-label="Verified merchant"
									className="size-4 shrink-0 text-foreground/45"
								/>
							)}
						</p>
						<p className="truncate text-[12.5px] text-foreground/45">
							{displayHost(deal.merchantUrl)}
						</p>
					</div>
					{featured && (
						<span className="un-seal shrink-0 rounded-full px-2.5 py-1 font-semibold text-[11px] uppercase tracking-wider">
							{deal.featured === "hero" ? "Hero" : "Featured"}
						</span>
					)}
				</div>
				<h3 className="line-clamp-2 font-semibold text-[16.5px] text-foreground leading-snug tracking-tight">
					<DealLink
						className="outline-none after:absolute after:inset-0 after:rounded-2xl hover:underline focus-visible:after:ring-2 focus-visible:after:ring-ring"
						deal={deal}
					>
						{deal.headline}
					</DealLink>
				</h3>
				<div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-foreground/55">
					<Countries countries={deal.countries} />
					<span aria-hidden="true" className="text-foreground/25">
						·
					</span>
					<time
						className={cn(
							!known && "invisible",
							ends.urgent &&
								"font-medium text-[oklch(0.58_0.2_27)] dark:text-[oklch(0.75_0.16_27)]"
						)}
						dateTime={deal.endsAt}
						suppressHydrationWarning
					>
						{ends.label}
					</time>
					<span className="relative z-10 -my-1.5 ml-auto">
						<DealShare
							label={`Share the ${merchant.name} deal`}
							text={`${merchant.name}: ${deal.headline}`}
							url={shareUrl}
						/>
					</span>
				</div>
			</div>

			<div aria-hidden="true" className="un-perforation mx-3 h-[3px]" />

			<div className="un-ticket-stub relative z-10 flex h-[88px] items-center justify-between gap-3 rounded-b-2xl px-4">
				<DiscountBig deal={deal} />
				{code ? (
					<button
						aria-label={copied ? `Copied ${code}` : `Copy code ${code}`}
						className={cn(
							"group/code flex min-w-0 items-center gap-2 rounded-xl border border-dashed py-2 pr-2.5 pl-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
							copied
								? "border-transparent bg-foreground text-background"
								: "border-foreground/25 text-foreground hover:border-foreground/50 hover:bg-foreground/[0.04]"
						)}
						onClick={copy}
						type="button"
					>
						<span className="flex min-w-0 flex-col items-start">
							<span
								className={cn(
									"font-medium text-[10px] uppercase tracking-wider",
									copied ? "text-background/60" : "text-foreground/45"
								)}
							>
								{copied ? "Copied" : "Code"}
							</span>
							<span className="max-w-full truncate font-semibold text-[15px] uppercase tracking-[0.08em]">
								{code}
							</span>
						</span>
						{copied ? (
							<Check aria-hidden="true" className="size-4 shrink-0" />
						) : (
							<Copy
								aria-hidden="true"
								className="size-4 shrink-0 opacity-50 group-hover/code:opacity-100"
							/>
						)}
					</button>
				) : (
					<DealLink
						className="relative inline-flex items-center gap-1 rounded-xl bg-foreground/[0.06] px-3 py-2 font-medium text-[13.5px] text-foreground outline-none transition-colors hover:bg-foreground hover:text-background focus-visible:ring-2 focus-visible:ring-ring"
						deal={deal}
					>
						No code needed
						<ArrowUpRight aria-hidden="true" className="size-3.5" />
					</DealLink>
				)}
			</div>
			<span aria-live="polite" className="sr-only">
				{copied ? `Code ${code} copied` : ""}
			</span>
		</article>
	);
}
