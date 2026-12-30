import { formatTime, zonedDaysBetween } from "@updatenight/ui/lib/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { Globe } from "lucide-react";
import type { ReactNode } from "react";
import { lastMoment } from "@/src/lib/deal-proposal";
import type { DealCategory, FlagCountry } from "./types";

// Country names come from countryName in lib/deals (Intl, every country);
// the picker order (quick picks and "More") lives there too.

export const CATEGORY_LABELS: Record<DealCategory, string> = {
	ai: "AI",
	"dev-tools": "Dev tools",
	hosting: "Hosting and cloud",
	design: "Design",
	productivity: "Productivity",
	security: "Security",
	learning: "Courses and books",
};

// Simplified flags, drawn on a 30 by 20 box. Windows has no flag emoji, so
// these keep the picker the same on every device.
const FLAGS: Record<FlagCountry, ReactNode> = {
	SG: (
		<>
			<rect fill="#EF3340" height="10" width="30" />
			<rect fill="#fff" height="10" width="30" y="10" />
			<circle cx="6.6" cy="5" fill="#fff" r="3.6" />
			<circle cx="8" cy="5" fill="#EF3340" r="3.3" />
			<g fill="#fff">
				<circle cx="10.6" cy="2.6" r="0.75" />
				<circle cx="12.6" cy="4" r="0.75" />
				<circle cx="11.9" cy="6.4" r="0.75" />
				<circle cx="9.3" cy="6.4" r="0.75" />
				<circle cx="8.6" cy="4" r="0.75" />
			</g>
		</>
	),
	MY: (
		<>
			<rect fill="#fff" height="20" width="30" />
			{[0, 2, 4, 6].map((i) => (
				<rect fill="#CC0001" height="2.86" key={i} width="30" y={i * 2.86} />
			))}
			<rect fill="#010066" height="11.4" width="15" />
			<circle cx="6" cy="5.7" fill="#FC0" r="3.6" />
			<circle cx="7.2" cy="5.7" fill="#010066" r="3.1" />
			<circle cx="10.6" cy="5.7" fill="#FC0" r="1.6" />
		</>
	),
	ID: (
		<>
			<rect fill="#E70011" height="10" width="30" />
			<rect fill="#fff" height="10" width="30" y="10" />
		</>
	),
	TH: (
		<>
			<rect fill="#A51931" height="20" width="30" />
			<rect fill="#F4F5F8" height="13.4" width="30" y="3.3" />
			<rect fill="#2D2A4A" height="6.7" width="30" y="6.65" />
		</>
	),
	PH: (
		<>
			<rect fill="#0038A8" height="10" width="30" />
			<rect fill="#CE1126" height="10" width="30" y="10" />
			<path d="M0 0 17.3 10 0 20Z" fill="#fff" />
			<circle cx="5.6" cy="10" fill="#FCD116" r="2.2" />
		</>
	),
	VN: (
		<>
			<rect fill="#DA251D" height="20" width="30" />
			<polygon
				fill="#FF0"
				points="15,4 16.41,8.06 20.71,8.15 17.28,10.74 18.53,14.85 15,12.4 11.47,14.85 12.72,10.74 9.29,8.15 13.59,8.06"
			/>
		</>
	),
	US: (
		<>
			<rect fill="#fff" height="20" width="30" />
			{[0, 2, 4, 6, 8, 10, 12].map((i) => (
				<rect fill="#B22234" height="1.54" key={i} width="30" y={i * 1.54} />
			))}
			<rect fill="#3C3B6E" height="10.8" width="13" />
		</>
	),
	GB: (
		<>
			<rect fill="#012169" height="20" width="30" />
			<path d="M0 0 30 20M30 0 0 20" stroke="#fff" strokeWidth="4" />
			<path d="M0 0 30 20M30 0 0 20" stroke="#C8102E" strokeWidth="1.4" />
			<path d="M15 0v20M0 10h30" stroke="#fff" strokeWidth="6" />
			<path d="M15 0v20M0 10h30" stroke="#C8102E" strokeWidth="3.4" />
		</>
	),
	AU: (
		<>
			<rect fill="#00008B" height="20" width="30" />
			<path d="M0 0 15 10M15 0 0 10" stroke="#fff" strokeWidth="2" />
			<path d="M7.5 0v10M0 5h15" stroke="#fff" strokeWidth="3" />
			<path d="M7.5 0v10M0 5h15" stroke="#C8102E" strokeWidth="1.6" />
			<g fill="#fff">
				<circle cx="7.5" cy="15" r="1.6" />
				<circle cx="22.5" cy="4" r="1" />
				<circle cx="26" cy="9" r="1" />
				<circle cx="19.5" cy="10" r="1" />
				<circle cx="22.5" cy="16" r="1" />
			</g>
		</>
	),
	JP: (
		<>
			<rect fill="#fff" height="20" width="30" />
			<circle cx="15" cy="10" fill="#BC002D" r="6" />
		</>
	),
	IN: (
		<>
			<rect fill="#FF9933" height="6.67" width="30" />
			<rect fill="#fff" height="6.67" width="30" y="6.67" />
			<rect fill="#138808" height="6.67" width="30" y="13.33" />
			<circle
				cx="15"
				cy="10"
				fill="none"
				r="2.4"
				stroke="#000080"
				strokeWidth="0.9"
			/>
		</>
	),
};

/** Letters of a country that has no drawn flag, in a flag-sized box. */
function CodeFlag({
	className,
	code,
	size,
}: {
	className?: string;
	code: string;
	size: number;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"inline-grid shrink-0 place-items-center rounded-[3px] bg-foreground/[0.08] font-semibold text-[8px] text-foreground/60 ring-1 ring-foreground/12",
				className
			)}
			style={{ height: (size * 2) / 3, width: size }}
		>
			{code.slice(0, 2)}
		</span>
	);
}

function hasFlag(code: string): code is FlagCountry {
	return Object.hasOwn(FLAGS, code);
}

/** A small flag, a globe for worldwide deals, or the code's letters. */
export function CountryFlag({
	className,
	code,
	size = 18,
}: {
	className?: string;
	code: string;
	size?: number;
}) {
	if (code === "WW") {
		return (
			<Globe
				aria-hidden="true"
				className={cn("shrink-0 text-foreground/60", className)}
				style={{ height: size * 0.82, width: size * 0.82 }}
			/>
		);
	}
	if (!hasFlag(code)) {
		return <CodeFlag className={className} code={code} size={size} />;
	}
	return (
		<span
			aria-hidden="true"
			className={cn(
				"inline-block shrink-0 overflow-hidden rounded-[3px] ring-1 ring-foreground/12",
				className
			)}
			style={{ height: (size * 2) / 3, width: size }}
		>
			<svg
				aria-hidden="true"
				className="block size-full"
				preserveAspectRatio="none"
				viewBox="0 0 30 20"
			>
				{FLAGS[code]}
			</svg>
		</span>
	);
}

// The seven 2026 accent hues, the same set the directory monograms use.
export const ACCENT_HUES = [72, 351.9, 320.6, 276, 202.9, 152.9, 122.8];

export function hueFor(name: string): number {
	let hash = 0;
	for (const char of name) {
		hash = (hash * 31 + char.charCodeAt(0)) % 9973;
	}
	return ACCENT_HUES[hash % ACCENT_HUES.length] ?? 276;
}

/**
 * "Ends today", "Ends tomorrow", "Ends 14 Dec", by the days of the viewer's
 * zone; urgent for the first two. An end at midnight belongs to the day
 * before; "Ended" follows the real end.
 */
export function endsLabel(endsAt: string, now: Date, zone: string) {
	if (Date.parse(endsAt) <= now.getTime()) {
		return { label: "Ended", urgent: false };
	}
	const lastDay = lastMoment(endsAt);
	const days = zonedDaysBetween(now, lastDay, zone);
	if (days < 1) {
		return { label: "Ends today", urgent: true };
	}
	if (days < 2) {
		return { label: "Ends tomorrow", urgent: true };
	}
	return {
		label: `Ends ${formatTime(lastDay, "shortDate", zone)}`,
		urgent: false,
	};
}

function isKnownCategory(slug: string): slug is DealCategory {
	return Object.hasOwn(CATEGORY_LABELS, slug);
}

/** The label of a category: the fixed one, else the slug in words. */
export function categoryLabel(slug: string): string {
	if (isKnownCategory(slug)) {
		return CATEGORY_LABELS[slug];
	}
	const words = slug.replaceAll("-", " ");
	return words.charAt(0).toUpperCase() + words.slice(1);
}
