/**
 * Black Friday and Cyber Monday deals, computed from the calendar so they
 * come back every year without anyone editing a date.
 *
 * This file is pure date logic. The Polar side lives in
 * `seasonal-discounts.ts`.
 */

export const SEASONAL_DEAL_PERCENT = 30;

export type SeasonalDealCode = "BF30" | "CM30";

export interface SeasonalDeal {
	/** Discount code, also valid when typed by hand at checkout. */
	code: SeasonalDealCode;
	/** First moment the code is no longer redeemable. */
	endsAt: Date;
	/** Last calendar day of the deal, as `YYYY-MM-DD`. */
	lastDay: string;
	name: "Black Friday" | "Cyber Monday";
	percentOff: number;
	/** First moment the code is redeemable. */
	startsAt: Date;
	year: number;
}

const HOUR_MS = 60 * 60 * 1000;
const NOVEMBER = 10;
const THURSDAY = 4;
// A calendar day starts first at UTC+14 and ends last at UTC-12. The windows
// use both, so no buyer sees a deal start late or end early in local time.
const EARLIEST_ZONE_HOURS = 14;
const LATEST_ZONE_HOURS = 12;

/** Day of November of US Thanksgiving, the fourth Thursday of the month. */
export function thanksgivingDay(year: number): number {
	const firstWeekday = new Date(Date.UTC(year, NOVEMBER, 1)).getUTCDay();
	const firstThursday = 1 + ((THURSDAY - firstWeekday + 7) % 7);
	return firstThursday + 21;
}

function dayStartAnywhere(year: number, novemberDay: number): Date {
	return new Date(
		Date.UTC(year, NOVEMBER, novemberDay) - EARLIEST_ZONE_HOURS * HOUR_MS
	);
}

function dayEndAnywhere(year: number, novemberDay: number): Date {
	return new Date(
		Date.UTC(year, NOVEMBER, novemberDay + 1) + LATEST_ZONE_HOURS * HOUR_MS
	);
}

function isoDay(year: number, novemberDay: number): string {
	// Date.UTC rolls a day past 30 November into December.
	return new Date(Date.UTC(year, NOVEMBER, novemberDay))
		.toISOString()
		.slice(0, 10);
}

/**
 * Both deals of one year. Black Friday is the day after Thanksgiving and its
 * code runs through the weekend; Cyber Monday is the Monday after and can
 * fall in December.
 */
export function seasonalDealsForYear(
	year: number
): [blackFriday: SeasonalDeal, cyberMonday: SeasonalDeal] {
	const friday = thanksgivingDay(year) + 1;
	const sunday = friday + 2;
	const monday = friday + 3;
	return [
		{
			code: "BF30",
			name: "Black Friday",
			percentOff: SEASONAL_DEAL_PERCENT,
			startsAt: dayStartAnywhere(year, friday),
			endsAt: dayEndAnywhere(year, sunday),
			lastDay: isoDay(year, sunday),
			year,
		},
		{
			code: "CM30",
			name: "Cyber Monday",
			percentOff: SEASONAL_DEAL_PERCENT,
			startsAt: dayStartAnywhere(year, monday),
			endsAt: dayEndAnywhere(year, monday),
			lastDay: isoDay(year, monday),
			year,
		},
	];
}

/**
 * The deal the site shows and applies at `now`, or null outside both windows.
 * The two windows overlap around the weekend's end, so the site switches from
 * Black Friday to Cyber Monday at Monday 00:00 UTC.
 */
export function activeSeasonalDeal(
	now: Date = new Date()
): SeasonalDeal | null {
	const year = now.getUTCFullYear();
	const [blackFriday, cyberMonday] = seasonalDealsForYear(year);
	const time = now.getTime();
	const handover = Date.UTC(year, NOVEMBER, thanksgivingDay(year) + 4);
	if (time >= handover && time < cyberMonday.endsAt.getTime()) {
		return cyberMonday;
	}
	if (time >= blackFriday.startsAt.getTime() && time < handover) {
		return blackFriday;
	}
	return null;
}
