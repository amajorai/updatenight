import { WORLDWIDE } from "@updatenight/types/deals";
import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";
import { NightSky } from "@/src/components/night-sky/night-sky";
import { type CampaignView, countryName } from "@/src/lib/deals";
import { Countdown } from "./countdown";
import { SaleDates } from "./sale-dates";

const CLOCK_TICKS = Array.from({ length: 12 }, (_, i) => ({
	angle: i * 30,
	major: i % 3 === 0,
}));

/** Two hands at twelve. They swing up when the page opens. */
function MidnightClock() {
	return (
		<div className="absolute top-8 right-[7%] hidden size-[118px] rounded-full shadow-[0_0_60px_10px_rgb(214_226_240/0.22)] sm:block lg:size-[138px]">
			<svg aria-hidden="true" className="size-full" viewBox="0 0 120 120">
				<circle cx="60" cy="60" fill="oklch(0.95 0.035 85)" r="58" />
				<circle
					cx="60"
					cy="60"
					fill="none"
					r="52"
					stroke="oklch(0.85 0.04 85)"
					strokeWidth="0.8"
				/>
				{CLOCK_TICKS.map((t) => (
					<line
						key={t.angle}
						stroke="oklch(0.42 0.05 280)"
						strokeLinecap="round"
						strokeWidth={t.major ? 3 : 1.5}
						transform={`rotate(${t.angle} 60 60)`}
						x1="60"
						x2="60"
						y1="9"
						y2={t.major ? 17 : 14}
					/>
				))}
				<g className="un-clock-hour">
					<line
						stroke="oklch(0.25 0.05 280)"
						strokeLinecap="round"
						strokeWidth="6"
						x1="60"
						x2="60"
						y1="62"
						y2="30"
					/>
				</g>
				<g className="un-clock-minute">
					<line
						stroke="oklch(0.25 0.05 280)"
						strokeLinecap="round"
						strokeWidth="3.5"
						x1="60"
						x2="60"
						y1="64"
						y2="18"
					/>
				</g>
				<circle cx="60" cy="60" fill="oklch(0.6 0.22 351.9)" r="4.5" />
			</svg>
		</div>
	);
}

/** Big for a short name like "12.12", smaller for "Black Friday" and longer. */
function titleSize(name: string): string {
	if (name.length <= 6) {
		return "text-[104px] sm:text-[152px] lg:text-[176px]";
	}
	if (name.length <= 12) {
		return "text-[64px] sm:text-[104px] lg:text-[128px]";
	}
	return "text-[44px] sm:text-[72px] lg:text-[88px]";
}

function dealCountLine(count: number, more: boolean, country: string) {
	const place =
		country === WORLDWIDE ? "worldwide" : `in ${countryName(country)}`;
	if (count === 0) {
		return <>No deals that work {place} yet</>;
	}
	const one = count === 1 && !more;
	const verb = one ? "works" : "work";
	const label = `${count.toLocaleString("en")}${more ? "+" : ""} ${one ? "deal" : "deals"}`;
	return (
		<>
			<span className="text-white">{label}</span> that {verb} {place}
		</>
	);
}

/**
 * The campaign poster at the top of /deals. `children` sits under the
 * poster, clear of its horizon: that is where the hero banners go.
 */
export function CampaignHero({
	campaign,
	children,
	country,
	dealCount,
	moreDeals = false,
	now,
	tagline,
}: {
	campaign: Pick<CampaignView, "endsAt" | "name" | "startsAt">;
	children?: ReactNode;
	country: string;
	/** Deals loaded for the country; `moreDeals` when another page exists. */
	dealCount: number;
	moreDeals?: boolean;
	now: number;
	tagline: string;
}) {
	return (
		<section aria-label={`${campaign.name} sale`} className="relative">
			<div className="relative isolate overflow-hidden rounded-[28px]">
				<NightSky priority seed={campaign.name} words="left" />
				<MidnightClock />
				{/* The room under the words is for the horizon. */}
				<div className="relative flex flex-col gap-5 px-6 pt-7 pb-32 sm:px-12 sm:pt-11 sm:pb-36">
					<p className="flex flex-wrap items-center gap-x-2 font-semibold text-[12px] text-white/75 uppercase tracking-[0.14em]">
						Update Night Deals
						<span className="text-white/30">/</span>
						<SaleDates format="shortDate" sale={campaign} />
					</p>
					<div>
						<h1
							className={cn(
								"un-display -ml-1 break-words text-white leading-[0.82]",
								titleSize(campaign.name)
							)}
						>
							{campaign.name}
						</h1>
						<p className="mt-4 max-w-md text-balance font-medium text-[17px] text-white/80 leading-snug sm:text-[19px]">
							{tagline}
						</p>
					</div>
					<Countdown
						endsAt={campaign.endsAt}
						initialNow={now}
						startsAt={campaign.startsAt}
					/>
					<p className="font-medium text-[14px] text-white/75">
						{dealCountLine(dealCount, moreDeals, country)}
					</p>
				</div>
			</div>
			{children && <div className="mt-3">{children}</div>}
		</section>
	);
}
