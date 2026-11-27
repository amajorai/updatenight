/** The running Black Friday or Cyber Monday deal, as `/api/billing/deal` returns it. */
export interface SeasonalOffer {
	code: string;
	endsAt: string;
	firstMonth: boolean;
	lastDay: string;
	lifetime: boolean;
	name: string;
	percentOff: number;
	startsAt: string;
}

export type SeasonalDealAudience = "members" | "sponsors";

export interface SeasonalDealCopy {
	code: string;
	lastDay: string;
	offer: string;
	title: string;
}

const lastDayFormat = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "long",
	timeZone: "UTC",
});

function memberOffer(deal: SeasonalOffer): string | null {
	const percent = `${deal.percentOff}%`;
	if (deal.lifetime && deal.firstMonth) {
		return `${percent} off Lifetime, and ${percent} off the first month of a monthly plan.`;
	}
	if (deal.lifetime) {
		return `${percent} off Lifetime.`;
	}
	if (deal.firstMonth) {
		return `${percent} off the first month of a monthly plan.`;
	}
	return null;
}

function sponsorOffer(deal: SeasonalOffer): string | null {
	if (!deal.firstMonth) {
		return null;
	}
	const percent = `${deal.percentOff}%`;
	return `${percent} off the first month of a monthly sponsorship, and ${percent} off a 30 day Spotlight.`;
}

/**
 * Banner text for one page, or null when the deal has nothing for that
 * audience. Sponsors only ever get the first-month offer.
 */
export function seasonalDealCopy(
	deal: SeasonalOffer | null,
	audience: SeasonalDealAudience
): SeasonalDealCopy | null {
	if (!deal) {
		return null;
	}
	const offer = audience === "members" ? memberOffer(deal) : sponsorOffer(deal);
	if (!offer) {
		return null;
	}
	const lastDay = new Date(`${deal.lastDay}T00:00:00Z`);
	if (Number.isNaN(lastDay.getTime())) {
		return null;
	}
	return {
		title: `${deal.name}: ${deal.percentOff}% off`,
		offer,
		code: deal.code,
		lastDay: lastDayFormat.format(lastDay),
	};
}

/** Reads the running deal from the API. Any failure means no banner. */
export async function fetchSeasonalOffer(): Promise<SeasonalOffer | null> {
	try {
		const response = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL ?? ""}/api/billing/deal`,
			{ next: { revalidate: 300 } }
		);
		if (!response.ok) {
			return null;
		}
		const body = (await response.json()) as { deal?: SeasonalOffer | null };
		return body.deal ?? null;
	} catch {
		return null;
	}
}
