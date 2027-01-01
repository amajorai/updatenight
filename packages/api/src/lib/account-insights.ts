import {
	type AccountInsights,
	INSIGHT_MIN_VIEWERS,
	INSIGHT_SOURCES,
	type InsightChange,
	type InsightCountries,
	type InsightDay,
	type InsightRange,
	type InsightSourceCounts,
	type InsightTotals,
} from "@updatenight/types/account-insights";
import { followStatsDays, type StoredFollowDay } from "./follow-series.ts";
import type { RolledDay } from "./insight-rollup.ts";
import { statsWindow } from "./view-stats.ts";

/**
 * The numbers of the Insights page, from the counts per day. Only what was
 * really counted: a number is compared with the days before only when those
 * days were counted in full.
 */

/** All time goes back this far at most, so the page stays small. */
export const ALL_TIME_DAYS = 1095;
/** Views are kept for 90 days, and with them who is a different viewer. */
export const VIEWER_DAYS = 90;

const ZONE_NAME = /^[A-Za-z][\w+\-/]{1,63}$/;

/** The time zone when it is a real one, else the other. */
export function zoneOr(value: string | undefined, other: string): string {
	if (!(value && ZONE_NAME.test(value))) {
		return other;
	}
	try {
		new Intl.DateTimeFormat("en", { timeZone: value });
		return value;
	} catch {
		return other;
	}
}

/** The page names this many countries. */
const TOP_COUNTRIES = 5;
/** One person alone in a country is not named. */
const MIN_IN_COUNTRY = 2;

/** The largest countries, or null while too few people have a known one. */
export function countriesOf(
	people: ReadonlyMap<string, number>
): InsightCountries | null {
	const rows = [...people].map(([code, count]) => ({ code, count }));
	const known = sumOf(rows, (row) => row.count);
	if (known < INSIGHT_MIN_VIEWERS) {
		return null;
	}
	const top = rows
		.filter((row) => row.count >= MIN_IN_COUNTRY)
		.toSorted((a, b) => b.count - a.count || a.code.localeCompare(b.code))
		.slice(0, TOP_COUNTRIES);
	return { others: known - sumOf(top, (row) => row.count), top };
}

export interface StoredInsightDay {
	day: string;
	likes?: number;
	linkClicks?: number;
	postViews?: number;
	profileViews?: number;
	shares?: number;
	sources?: Partial<InsightSourceCounts>;
	viewers?: number;
}

/** The days the page shows, and as many days before them to compare with. */
export function insightDates(
	range: InsightRange,
	firstDay: string | null,
	now: number
): { before: string[]; dates: string[] } {
	if (range === "all") {
		const { dates } = statsWindow(ALL_TIME_DAYS, now);
		const today = dates.slice(-1);
		return {
			before: [],
			dates: firstDay
				? dates.filter((date) => date >= firstDay || date === today[0])
				: today,
		};
	}
	const days = Number(range);
	const { dates } = statsWindow(days * 2, now);
	return { before: dates.slice(0, days), dates: dates.slice(days) };
}

export interface InsightInput {
	/** The days before the range; empty when there is nothing to compare. */
	before: string[];
	countedSince: string;
	dates: string[];
	followersNow: number;
	follows: StoredFollowDay[];
	followsSince: string | null;
	handle: string;
	hours: number[];
	/** Counts from the views that are not in the daily counts yet. */
	live: RolledDay[];
	name: string;
	range: InsightRange;
	replies: { count: number; day: string }[];
	/** The last day whose views come from the daily counts. */
	rolledThrough: string | null;
	stored: StoredInsightDay[];
	timeZone: string;
	/** Different viewers, and how many of them follow this person. */
	viewers: {
		before: number | null;
		/** People per country, without those whose country is not known. */
		countries: ReadonlyMap<string, number>;
		followerCountries: ReadonlyMap<string, number>;
		followers: number;
		now: number;
	};
	viewersFrom: string;
	viewsSince: string;
	websiteUrl: string | null;
}

type Counts = Omit<InsightDay, "followers" | "follows" | "unfollows">;

/** The counts of each day; a day without a record counts as zero. */
function countsOf(dates: string[], input: InsightInput): Counts[] {
	const stored = new Map(input.stored.map((row) => [row.day, row]));
	const live = new Map(input.live.map((row) => [row.day, row]));
	const replies = new Map(input.replies.map((row) => [row.day, row.count]));
	return dates.map((date) => {
		const kept = stored.get(date);
		const done = Boolean(input.rolledThrough && date <= input.rolledThrough);
		const views = done ? kept : live.get(date);
		return {
			date,
			likes: kept?.likes ?? 0,
			linkClicks: kept?.linkClicks ?? 0,
			postViews: views?.postViews ?? 0,
			profileViews: views?.profileViews ?? 0,
			replies: replies.get(date) ?? 0,
			shares: views?.shares ?? 0,
			viewers: views?.viewers ?? 0,
		};
	});
}

const sumOf = <Row>(rows: readonly Row[], pick: (row: Row) => number) =>
	rows.reduce((total, row) => total + pick(row), 0);

export function changeOf(now: number, before: number): InsightChange {
	return {
		before,
		now,
		percent: before > 0 ? Math.round(((now - before) / before) * 100) : null,
	};
}

const interactionsOf = (rows: readonly Counts[]) =>
	sumOf(rows, (row) => row.likes + row.replies + row.shares);

const postViewsOf = (rows: readonly Counts[]) =>
	sumOf(rows, (row) => row.postViews);

const viewsOf = (rows: readonly Counts[]) =>
	postViewsOf(rows) + sumOf(rows, (row) => row.profileViews);

const netOf = (follows: readonly StoredFollowDay[], dates: string[]) => {
	const days = new Set(dates);
	return sumOf(
		follows.filter((row) => days.has(row.day)),
		(row) => (row.follows ?? 0) - (row.unfollows ?? 0)
	);
};

function changesOf(
	input: InsightInput,
	days: Counts[],
	totals: InsightTotals
): AccountInsights["changes"] {
	const [first] = input.before;
	// The first day of a count is only part of a day, so it is no full one.
	const inFull = (since: string | null) =>
		Boolean(first && since && first > since);
	const before = countsOf(input.before, input);
	const counted = inFull(input.countedSince);
	let views: AccountInsights["changes"]["views"] = null;
	if (counted) {
		views = { ...changeOf(totals.views, viewsOf(before)), postsOnly: false };
	} else if (inFull(input.viewsSince)) {
		views = {
			...changeOf(postViewsOf(days), postViewsOf(before)),
			postsOnly: true,
		};
	}
	return {
		followers: inFull(input.followsSince)
			? changeOf(totals.netFollowers, netOf(input.follows, input.before))
			: null,
		interactions: counted
			? changeOf(totals.interactions, interactionsOf(before))
			: null,
		viewers:
			counted && input.viewers.before !== null
				? changeOf(input.viewers.now, input.viewers.before)
				: null,
		views,
	};
}

function sourcesOf(input: InsightInput): InsightSourceCounts | null {
	const days = new Set(input.dates);
	const rows = input.stored.filter((row) => days.has(row.day));
	const counts = Object.fromEntries(
		INSIGHT_SOURCES.map((source) => [
			source,
			sumOf(rows, (row) => row.sources?.[source] ?? 0),
		])
	) as InsightSourceCounts;
	return Object.values(counts).some((count) => count > 0) ? counts : null;
}

export function accountInsightsOf(input: InsightInput): AccountInsights {
	const counts = countsOf(input.dates, input);
	const followDays = new Map(
		followStatsDays(input.dates, input.follows, [], input.followersNow).map(
			(day) => [day.date, day]
		)
	);
	const days = counts.map((day): InsightDay => {
		const follow = followDays.get(day.date);
		return {
			...day,
			followers: follow?.followers ?? 0,
			follows: follow?.gained ?? 0,
			unfollows: follow?.lost ?? 0,
		};
	});
	const total = (pick: (day: InsightDay) => number) => sumOf(days, pick);
	const totals: InsightTotals = {
		followers: input.followersNow,
		follows: total((day) => day.follows),
		interactions: interactionsOf(counts),
		likes: total((day) => day.likes),
		linkClicks: total((day) => day.linkClicks),
		netFollowers: total((day) => day.follows - day.unfollows),
		postViews: postViewsOf(counts),
		profileViews: total((day) => day.profileViews),
		replies: total((day) => day.replies),
		shares: total((day) => day.shares),
		unfollows: total((day) => day.unfollows),
		viewers: input.viewers.now,
		views: viewsOf(counts),
	};
	// With a handful of viewers these numbers would point at one person.
	const enough = input.viewers.now >= INSIGHT_MIN_VIEWERS;
	return {
		audience: enough
			? {
					followers: input.viewers.followers,
					others: input.viewers.now - input.viewers.followers,
				}
			: null,
		changes: changesOf(input, counts, totals),
		countries: {
			followers: countriesOf(input.viewers.followerCountries),
			viewers: countriesOf(input.viewers.countries),
		},
		countedSince: input.countedSince,
		days,
		followsSince: input.followsSince,
		handle: input.handle,
		hours: enough ? input.hours : null,
		name: input.name,
		range: input.range,
		sources: enough ? sourcesOf(input) : null,
		timeZone: input.timeZone,
		totals,
		viewersFrom: input.viewersFrom,
		websiteUrl: input.websiteUrl,
	};
}
