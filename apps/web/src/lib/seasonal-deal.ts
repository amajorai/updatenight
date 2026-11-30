/** The running Black Friday or Cyber Monday deal, as `/api/billing/deal` returns it. */
export interface SeasonalOffer {
	code: string;
	/** First moment the code is no longer redeemable, as an ISO time. */
	endsAt: string;
	firstMonth: boolean;
	lifetime: boolean;
	name: string;
	percentOff: number;
	/** First moment the code is redeemable, as an ISO time. */
	startsAt: string;
}

export type SeasonalDealAudience = "members" | "sponsors";

export interface SeasonalDealCopy {
	code: string;
	/** When the code stops working, with its time zone, like `30 November at 12:00 UTC`. */
	endsAt: string;
	offer: string;
	title: string;
}

// The end is printed in UTC, the zone the API computes it in, so every
// visitor reads the same moment whatever their own zone.
const endDayFormat = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "long",
	timeZone: "UTC",
});
const endTimeFormat = new Intl.DateTimeFormat("en-GB", {
	hour: "2-digit",
	hourCycle: "h23",
	minute: "2-digit",
	timeZone: "UTC",
});

/** `30 November at 12:00 UTC` for the given moment. */
export function formatDealEnd(endsAt: Date): string {
	return `${endDayFormat.format(endsAt)} at ${endTimeFormat.format(endsAt)} UTC`;
}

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
 * audience or does not run at `now`. Sponsors only ever get the first-month
 * offer. `now` is the server's clock: a cached answer from the API or a
 * cached page never shows a deal past its end.
 */
export function seasonalDealCopy(
	deal: SeasonalOffer | null,
	audience: SeasonalDealAudience,
	now: Date = new Date()
): SeasonalDealCopy | null {
	if (!deal) {
		return null;
	}
	const startsAt = new Date(deal.startsAt);
	const endsAt = new Date(deal.endsAt);
	if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
		return null;
	}
	const time = now.getTime();
	if (time < startsAt.getTime() || time >= endsAt.getTime()) {
		return null;
	}
	const offer = audience === "members" ? memberOffer(deal) : sponsorOffer(deal);
	if (!offer) {
		return null;
	}
	return {
		title: `${deal.name}: ${deal.percentOff}% off`,
		offer,
		code: deal.code,
		endsAt: formatDealEnd(endsAt),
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
