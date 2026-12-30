import { SPONSORSHIP_TIERS, type SponsorshipSlot } from "./constants.ts";

/**
 * What the advertise pages show and send, built from SPONSORSHIP_TIERS so a
 * price or a limit is written in one place only. A hidden tier is not shown
 * and not sold.
 */

/** The kinds of entry a category placement is sold for, as a buyer reads them. */
export const SPONSOR_KIND_LABELS = {
	tool: "Tools",
	skill: "Agent skills",
	mcp: "MCP servers",
	"component-library": "Component libraries",
	component: "Components",
} as const;

export type SponsorKind = keyof typeof SPONSOR_KIND_LABELS;

export const SPONSOR_KINDS = Object.keys(SPONSOR_KIND_LABELS) as SponsorKind[];

export function isSponsorKind(value: unknown): value is SponsorKind {
	return typeof value === "string" && Object.hasOwn(SPONSOR_KIND_LABELS, value);
}

/** Whether a placement shows an entry, so it is empty until one is linked. */
export function needsEntry(slot: unknown): boolean {
	return (
		typeof slot === "string" &&
		Object.hasOwn(SPONSORSHIP_TIERS, slot) &&
		SPONSORSHIP_TIERS[slot as SponsorshipSlot].showsEntry
	);
}

export interface SponsorPlan {
	features: string[];
	maxSlots: number | null;
	name: string;
	/** "/mo" for a monthly plan, " once" for a single payment. */
	period: string;
	perKind: boolean;
	/** "$199" */
	price: string;
	/** "$199 per month" or "$99 once", as the docs write it. */
	priceText: string;
	slot: SponsorshipSlot;
	summary: string;
}

const PLAN_ORDER = ["spotlight", "starter", "platinum"] as const;

function amountOf(slot: SponsorshipSlot): number {
	const tier = SPONSORSHIP_TIERS[slot];
	return "monthlyPrice" in tier ? tier.monthlyPrice : tier.price;
}

/** The price of a placement as the pages and the docs write it. */
export function sponsorPriceText(slot: SponsorshipSlot): string {
	const tier = SPONSORSHIP_TIERS[slot];
	return `$${amountOf(slot)} ${tier.recurring ? "per month" : "once"}`;
}

const { platinum, spotlight, starter } = SPONSORSHIP_TIERS;

const COPY: Record<
	(typeof PLAN_ORDER)[number],
	{ features: string[]; summary: string }
> = {
	spotlight: {
		summary: `A Sponsored badge on your entry for ${spotlight.durationDays} days.`,
		features: [
			"Sponsored badge on your entry's card",
			`Runs for ${spotlight.durationDays} days`,
			"One payment, no renewal",
		],
	},
	starter: {
		summary: "Your entry first in the directory list of its kind.",
		features: [
			"Shown first on the directory page of its kind",
			"Sponsored badge on your entry's card",
			`${starter.maxSlots} places for each kind`,
			"Renews monthly, cancel any time",
		],
	},
	platinum: {
		summary: "Your card in the right column of the home page.",
		features: [
			"Your logo, name, short text and link",
			`${platinum.maxSlots === 1 ? "One sponsor" : `${platinum.maxSlots} sponsors`} at a time`,
			"Renews monthly, cancel any time",
		],
	},
};

/** The placements on sale, cheapest first. */
export const SPONSOR_PLANS: SponsorPlan[] = PLAN_ORDER.filter(
	(slot) => !SPONSORSHIP_TIERS[slot].hidden
).map((slot) => {
	const tier = SPONSORSHIP_TIERS[slot];
	return {
		slot,
		name: tier.name,
		price: `$${amountOf(slot)}`,
		period: tier.recurring ? "/mo" : " once",
		priceText: sponsorPriceText(slot),
		perKind: tier.perKind,
		maxSlots: tier.maxSlots,
		...COPY[slot],
	};
});

/** The common questions under the plans. */
export const SPONSOR_FAQ: { a: string; q: string }[] = [
	{
		q: "Who will see it?",
		a: "People who come to Update Night to find AI tools, agent skills, MCP servers and components.",
	},
	{
		q: "When does it go live?",
		a: "After you pay, you fill in a short form with your links and text. We get your details right away and review them within 24 hours.",
	},
	{
		q: "Can I cancel a monthly plan?",
		a: "Yes. Cancel any time through Polar, which takes the payment. Your place stays until the end of the month you paid for.",
	},
	{
		q: `What is a ${spotlight.name.toLowerCase()}?`,
		a: `A Sponsored badge on your entry for ${spotlight.durationDays} days, for one payment of $${spotlight.price}. It does not renew.`,
	},
];

/** What the checkout of a placement is sent: the kind only where it is sold per kind. */
export function sponsorCheckoutBody(
	slot: SponsorshipSlot,
	kind?: SponsorKind | null
): { kind?: SponsorKind; slot: SponsorshipSlot } {
	if (SPONSORSHIP_TIERS[slot].perKind && kind) {
		return { slot, kind };
	}
	return { slot };
}

export interface SponsorSlotInfo {
	activeCount: number;
	available: boolean;
	byKind?: Partial<Record<string, { activeCount: number; available: boolean }>>;
	maxSlots: number | null;
}

const FIRST_KIND: SponsorKind = "tool";

/** The first kind that still has a place, or the first kind when none has. */
export function firstOpenKind(info: SponsorSlotInfo | undefined): SponsorKind {
	return (
		SPONSOR_KINDS.find((kind) => info?.byKind?.[kind]?.available !== false) ??
		FIRST_KIND
	);
}

/**
 * How many places are left, for the kind picked where a placement is sold
 * per kind. Null when there is no limit or nothing is known.
 */
export function placesLeft(
	info: SponsorSlotInfo | undefined,
	kind?: SponsorKind | null
): { available: boolean; label: string } | null {
	if (!info || info.maxSlots === null) {
		return null;
	}
	const counted = kind && info.byKind ? info.byKind[kind] : info;
	if (!counted) {
		return null;
	}
	const left = Math.max(info.maxSlots - counted.activeCount, 0);
	if (!counted.available || left === 0) {
		return { available: false, label: "Sold out" };
	}
	return {
		available: true,
		label: `${left} ${left === 1 ? "place" : "places"} left`,
	};
}
