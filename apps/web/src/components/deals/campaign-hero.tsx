import { WORLDWIDE } from "@updatenight/types/deals";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";
import { type CampaignView, countryName } from "@/src/lib/deals";
import { Countdown } from "./countdown";

// A small seeded random, so the stars and lit windows are the same on the
// server and the client.
function seeded(seed: number) {
	let s = seed;
	return () => {
		s = (s * 16_807) % 2_147_483_647;
		return (s - 1) / 2_147_483_646;
	};
}

const STARS = (() => {
	const r = seeded(1212);
	return Array.from({ length: 70 }, (_, i) => ({
		cx: r() * 100,
		cy: r() * 58,
		r: r() < 0.12 ? 1.4 : 0.5 + r() * 0.6,
		delay: (i % 9) * 0.45,
		twinkle: r() < 0.35,
	}));
})();

// The business district: [x, width, height, roof].
const TOWERS: [number, number, number, "flat" | "spire" | "step" | "slant"][] =
	[
		[30, 44, 104, "flat"],
		[78, 36, 150, "step"],
		[118, 52, 196, "spire"],
		[174, 30, 132, "flat"],
		[208, 48, 222, "slant"],
		[260, 40, 172, "flat"],
		[304, 56, 206, "step"],
		[364, 34, 142, "flat"],
		[402, 50, 182, "spire"],
		[456, 34, 120, "flat"],
		[494, 44, 92, "flat"],
	];

const FAR: [number, number, number][] = [
	[0, 60, 70],
	[56, 40, 118],
	[150, 46, 96],
	[230, 38, 150],
	[340, 60, 110],
	[440, 42, 136],
	[540, 70, 80],
	[640, 50, 66],
	[880, 60, 92],
	[1040, 54, 74],
	[1150, 60, 98],
];

const BASE = 260;

function Tower({
	x,
	w,
	h,
	roof,
	seed,
}: {
	x: number;
	w: number;
	h: number;
	roof: string;
	seed: number;
}) {
	const top = BASE - h;
	const r = seeded(seed);
	const windows: { x: number; y: number }[] = [];
	for (let y = top + 10; y < BASE - 8; y += 9) {
		for (let wx = x + 5; wx < x + w - 6; wx += 7) {
			if (r() < 0.16) {
				windows.push({ x: wx, y });
			}
		}
	}
	return (
		<g>
			<rect height={h} width={w} x={x} y={top} />
			{roof === "spire" && (
				<path
					d={`M${x + w / 2 - 2} ${top} L${x + w / 2} ${top - 26} L${x + w / 2 + 2} ${top}Z`}
				/>
			)}
			{roof === "step" && (
				<rect height={12} width={w * 0.6} x={x + w * 0.2} y={top - 12} />
			)}
			{roof === "slant" && (
				<path d={`M${x} ${top} L${x + w} ${top - 18} L${x + w} ${top}Z`} />
			)}
			{windows.map((win) => (
				<rect
					className="fill-[oklch(0.9_0.1_85/0.55)]"
					height={3}
					key={`${win.x}-${win.y}`}
					width={3}
					x={win.x}
					y={win.y}
				/>
			))}
		</g>
	);
}

/** Singapore at night: the business district, Marina Bay Sands, the Flyer and the Supertrees. */
function Skyline() {
	const capsules = Array.from({ length: 28 }, (_, i) => {
		const a = (i / 28) * Math.PI * 2;
		return { x: 1010 + Math.cos(a) * 82, y: 150 + Math.sin(a) * 82, i };
	});
	const skyParkLights = Array.from({ length: 22 }, (_, i) => ({
		id: `light-${i}`,
		x: 690 + i * 10.4,
		y: 95 - i * 0.32,
	}));
	const spokes = Array.from({ length: 16 }, (_, i) => ({
		angle: (i / 16) * Math.PI * 2,
		id: `spoke-${i}`,
	}));
	const trees: [number, number, number][] = [
		[1096, 168, 46],
		[1136, 136, 60],
		[1120, 200, 30],
		[1176, 180, 42],
	];
	const treeLights = trees.flatMap(([cx, top, w]) =>
		Array.from({ length: 7 }, (_, i) => ({
			id: `${cx}-${i}`,
			odd: i % 2 === 1,
			x: cx - w / 2 + 4 + (i * (w - 8)) / 6,
			y: top + 1.5,
		}))
	);
	return (
		<svg
			aria-hidden="true"
			className="block h-full w-full"
			preserveAspectRatio="xMidYMax slice"
			viewBox="0 0 1200 260"
		>
			<g className="fill-[oklch(0.25_0.055_288)]">
				{FAR.map(([x, w, h]) => (
					<rect height={h} key={x} width={w} x={x} y={BASE - h} />
				))}
			</g>
			<g className="fill-[oklch(0.12_0.03_268)]">
				{TOWERS.map(([x, w, h, roof], i) => (
					<Tower h={h} key={x} roof={roof} seed={i + 7} w={w} x={x} />
				))}
				{/* ArtScience Museum: a lotus of curved fingers */}
				<path d="M580 260 Q584 236 596 222 Q600 244 606 260Z M600 260 Q606 228 620 212 Q622 240 626 260Z M620 260 Q628 226 644 214 Q644 242 646 260Z M640 260 Q650 236 664 228 Q662 248 664 260Z" />
				{/* Marina Bay Sands: three towers and the SkyPark */}
				{[700, 768, 836].map((x) => (
					<path
						d={`M${x} 100 L${x + 40} 100 L${x + 46} ${BASE} L${x - 8} ${BASE}Z`}
						key={x}
					/>
				))}
				<path d="M684 92 L912 84 Q926 84 930 90 L910 99 L684 101Z" />
			</g>
			<g className="fill-[oklch(0.9_0.12_80/0.8)]">
				{skyParkLights.map((l) => (
					<circle cx={l.x} cy={l.y} key={l.id} r={1} />
				))}
			</g>
			{/* Singapore Flyer */}
			<g className="stroke-[oklch(0.3_0.05_285)]" fill="none">
				<circle cx="1010" cy="150" r="82" strokeWidth="3" />
				{spokes.map((s) => (
					<line
						key={s.id}
						strokeWidth="0.8"
						x1="1010"
						x2={1010 + Math.cos(s.angle) * 82}
						y1="150"
						y2={150 + Math.sin(s.angle) * 82}
					/>
				))}
				<path d="M1010 150 L984 252 M1010 150 L1036 252" strokeWidth="4" />
			</g>
			<g>
				{capsules.map((c) => (
					<circle
						className={
							c.i % 4 === 0
								? "fill-[oklch(0.88_0.13_202.9)]"
								: "fill-[oklch(0.92_0.08_85/0.85)]"
						}
						cx={c.x}
						cy={c.y}
						key={c.i}
						r="2.6"
					/>
				))}
			</g>
			<rect
				className="fill-[oklch(0.12_0.03_268)]"
				height="22"
				width="104"
				x="958"
				y="238"
			/>
			{/* Supertrees */}
			<g className="fill-[oklch(0.12_0.03_268)]">
				{trees.map(([cx, top, w]) => (
					<g key={cx}>
						<path
							d={`M${cx - 6} ${BASE} L${cx + 6} ${BASE} L${cx + 2} ${top + 20} L${cx - 2} ${top + 20}Z`}
						/>
						<path
							d={`M${cx - w / 2} ${top} Q${cx} ${top + 4} ${cx + w / 2} ${top} Q${cx + 6} ${top + 16} ${cx + 3} ${top + 26} L${cx - 3} ${top + 26} Q${cx - 6} ${top + 16} ${cx - w / 2} ${top}Z`}
						/>
					</g>
				))}
			</g>
			<g>
				{treeLights.map((l) => (
					<circle
						className={
							l.odd
								? "fill-[oklch(0.75_0.2_320.6)]"
								: "fill-[oklch(0.8_0.17_351.9)]"
						}
						cx={l.x}
						cy={l.y}
						key={l.id}
						r="1.3"
					/>
				))}
			</g>
		</svg>
	);
}

const CLOCK_TICKS = Array.from({ length: 12 }, (_, i) => ({
	angle: i * 30,
	major: i % 3 === 0,
}));

/** Two hands at twelve. They swing up when the page opens. */
function MidnightClock() {
	return (
		<div className="absolute top-8 right-[7%] hidden size-[118px] rounded-full shadow-[0_0_60px_10px_oklch(0.9_0.06_85/0.22),0_0_160px_40px_oklch(0.7_0.12_300/0.18)] sm:block lg:size-[138px]">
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
	const label = `${count.toLocaleString("en")}${more ? "+" : ""} ${count === 1 && !more ? "deal" : "deals"}`;
	return (
		<>
			<span className="text-white">{label}</span> that work {place}
		</>
	);
}

/**
 * The campaign poster at the top of /deals. `children` sits under the
 * poster, overlapping its water line: that is where the hero banners go.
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
			<div className="un-deals-sky relative isolate overflow-hidden rounded-[28px]">
				<svg
					aria-hidden="true"
					className="absolute inset-0 h-full w-full"
					preserveAspectRatio="none"
				>
					{STARS.map((s) => (
						<circle
							className={s.twinkle ? "un-deals-star" : undefined}
							cx={`${s.cx}%`}
							cy={`${s.cy}%`}
							fill="white"
							key={`${s.cx}-${s.cy}`}
							opacity={0.75}
							r={s.r}
							style={{ animationDelay: `${s.delay}s` }}
						/>
					))}
				</svg>
				<MidnightClock />
				{/* Fixed heights: the text block above reserves room, so the city never runs under the words. */}
				<div className="un-deals-glow absolute inset-x-0 bottom-[64px] h-[240px] opacity-70" />
				<div className="absolute inset-x-0 bottom-[64px] h-[150px] sm:h-[200px]">
					<Skyline />
				</div>
				<div className="un-deals-water absolute inset-x-0 bottom-0 h-[64px] overflow-hidden">
					<div className="un-deals-glow absolute inset-x-0 -top-1/2 h-full -scale-y-100 opacity-35" />
					<div className="absolute inset-x-0 top-0 h-[250%] -scale-y-100 opacity-20 blur-[1.5px]">
						<Skyline />
					</div>
				</div>

				<div className="relative flex flex-col gap-5 px-6 pt-7 pb-[230px] sm:px-12 sm:pt-11 sm:pb-[280px]">
					<p className="flex flex-wrap items-center gap-x-2 font-semibold text-[12px] text-white/60 uppercase tracking-[0.14em]">
						Update Night Deals
						<span className="text-white/30">/</span>
						<LocalTime format="shortDate" value={campaign.startsAt} /> to{" "}
						<LocalTime format="shortDate" value={campaign.endsAt} />
					</p>
					<div>
						<h1
							className={cn(
								"un-display un-deals-title -ml-1 break-words leading-[0.82]",
								titleSize(campaign.name)
							)}
						>
							{campaign.name}
						</h1>
						<p className="mt-4 max-w-md text-balance font-medium text-[17px] text-white/75 leading-snug sm:text-[19px]">
							{tagline}
						</p>
					</div>
					<Countdown
						endsAt={campaign.endsAt}
						initialNow={now}
						startsAt={campaign.startsAt}
					/>
					<p className="font-medium text-[14px] text-white/60">
						{dealCountLine(dealCount, moreDeals, country)}
					</p>
				</div>
			</div>
			{children && (
				<div className="relative z-10 -mt-20 px-3 sm:-mt-16 sm:px-6">
					{children}
				</div>
			)}
		</section>
	);
}
