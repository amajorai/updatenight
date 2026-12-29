/**
 * The sales seasons that come back every year: Black Friday to Cyber Monday
 * and 12.12. Their dates follow a rule, so the next ones are known before
 * anybody creates a campaign. The campaign seed inserts them and the public
 * calendar on /deals shows them. A season never names a deal or a merchant.
 */
import {
	type CampaignStatus,
	type DealKind,
	SEA_COUNTRIES,
	WORLDWIDE,
} from "@updatenight/types/deals";
import { campaignSchedule } from "./deals.ts";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const NOVEMBER = 10;
const DECEMBER = 11;
const THURSDAY = 4;
const WEEK_DAYS = 7;
const SINGAPORE_OFFSET_HOURS = 8;
const US_PACIFIC_OFFSET_HOURS = 8;

const MONTHS: Record<number, string> = {
	[NOVEMBER]: "November",
	[DECEMBER]: "December",
};

export interface CampaignSeed {
	countries: string[];
	description: string;
	endsAt: Date;
	kinds: DealKind[];
	name: string;
	slug: string;
	startsAt: Date;
}

/** The Friday after Thanksgiving (the fourth Thursday of November). */
function blackFriday(year: number): Date {
	const firstWeekday = new Date(Date.UTC(year, NOVEMBER, 1)).getUTCDay();
	const firstThursday = 1 + ((THURSDAY - firstWeekday + WEEK_DAYS) % WEEK_DAYS);
	const fourthThursday = firstThursday + 3 * WEEK_DAYS;
	return new Date(Date.UTC(year, NOVEMBER, fourthThursday + 1));
}

/** Black Friday and Cyber Monday of a year, worldwide. */
export function blackFridaySeason(year: number): CampaignSeed {
	const friday = blackFriday(year);
	const monday = new Date(friday.getTime() + 3 * DAY_MS);
	const fridayMonth = MONTHS[friday.getUTCMonth()];
	const mondayMonth = MONTHS[monday.getUTCMonth()];
	const from =
		fridayMonth === mondayMonth
			? `${friday.getUTCDate()}`
			: `${friday.getUTCDate()} ${fridayMonth}`;
	return {
		slug: `bfcm-${year}`,
		name: `Black Friday and Cyber Monday ${year}`,
		description: `Black Friday to Cyber Monday, worldwide: software and shop deals from Friday ${from} to Monday ${monday.getUTCDate()} ${mondayMonth} ${year}.`,
		// Friday 00:00 UTC to the end of Monday in US Pacific time (UTC-8), so
		// the whole Cyber Monday is in.
		startsAt: friday,
		endsAt: new Date(
			monday.getTime() + DAY_MS + US_PACIFIC_OFFSET_HOURS * HOUR_MS
		),
		countries: [WORLDWIDE],
		kinds: ["software", "shop"],
	};
}

/** 12.12 of a year, in Singapore and Southeast Asia. */
export function twelveTwelveSeason(year: number): CampaignSeed {
	// 12 December, 00:00 to 24:00 Singapore time (UTC+8).
	const startsAt = new Date(
		Date.UTC(year, DECEMBER, 12) - SINGAPORE_OFFSET_HOURS * HOUR_MS
	);
	return {
		slug: `12-12-${year}`,
		name: `12.12 ${year}`,
		description:
			"The 12.12 sale in Singapore and Southeast Asia: software and shop deals for 12 December.",
		startsAt,
		endsAt: new Date(startsAt.getTime() + DAY_MS),
		countries: [...SEA_COUNTRIES],
		kinds: ["software", "shop"],
	};
}

const SEASONS = [blackFridaySeason, twelveTwelveSeason];

/** The next time each season starts after `now`, the soonest first. */
export function upcomingSeasons(now: Date): CampaignSeed[] {
	const year = now.getUTCFullYear();
	return SEASONS.map((season) => {
		const thisYear = season(year);
		return thisYear.startsAt.getTime() > now.getTime()
			? thisYear
			: season(year + 1);
	}).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/** A stored campaign, as the calendar needs it. */
export interface CalendarCampaign {
	countries?: string[];
	description?: string;
	endsAt: Date;
	inviteAt: Date;
	kinds?: DealKind[];
	name: string;
	slug: string;
	startsAt: Date;
	status: CampaignStatus;
}

/** One sale of the public calendar (GET /api/campaigns/calendar). */
export interface CalendarSeason {
	countries: string[];
	description?: string;
	endsAt: Date;
	kinds: DealKind[];
	name: string;
	/** True once the campaign exists, so it has a page of its own. */
	page: boolean;
	slug: string;
	startsAt: Date;
	/** When deals can be proposed. */
	submissionsOpenAt: Date;
	/** True while members can propose a deal for it. */
	takesProposals: boolean;
}

/**
 * True while members can propose a deal for a campaign: from its invite time
 * on, or earlier when an admin opened it by hand, until it closes or ends.
 */
export function takesProposals(
	campaign: { endsAt: Date; inviteAt: Date; status: string },
	now: Date
): boolean {
	return (
		campaign.status !== "closed" &&
		now.getTime() < campaign.endsAt.getTime() &&
		(campaign.status === "open" || now.getTime() >= campaign.inviteAt.getTime())
	);
}

/**
 * The calendar at `now`: the stored campaigns that are not over, and the
 * next seasons nobody created a campaign for yet, the soonest first. A
 * stored campaign wins over the season with its slug, so an admin's dates
 * show and a season an admin closed stays away. The caller passes the
 * campaigns that have not ended and those with the slug of a season.
 */
export function dealsCalendar(
	campaigns: readonly CalendarCampaign[],
	now: Date
): CalendarSeason[] {
	const stored = new Set(campaigns.map((campaign) => campaign.slug));
	const running: CalendarSeason[] = campaigns
		.filter(
			(campaign) =>
				campaign.status !== "closed" &&
				campaign.endsAt.getTime() > now.getTime()
		)
		.map((campaign) => ({
			slug: campaign.slug,
			name: campaign.name,
			...(campaign.description ? { description: campaign.description } : {}),
			startsAt: campaign.startsAt,
			endsAt: campaign.endsAt,
			countries: campaign.countries ?? [],
			kinds: campaign.kinds ?? [],
			submissionsOpenAt: campaign.inviteAt,
			takesProposals: takesProposals(campaign, now),
			page: true,
		}));
	const planned: CalendarSeason[] = upcomingSeasons(now)
		.filter((season) => !stored.has(season.slug))
		.map((season) => ({
			...season,
			submissionsOpenAt: campaignSchedule(season.startsAt).inviteAt,
			takesProposals: false,
			page: false,
		}));
	return [...running, ...planned].sort(
		(a, b) => a.startsAt.getTime() - b.startsAt.getTime()
	);
}
