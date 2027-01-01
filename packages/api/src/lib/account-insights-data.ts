import type {
	AccountInsights,
	InsightRange,
} from "@updatenight/types/account-insights";
import type { PipelineStage } from "mongoose";
import {
	accountInsightsOf,
	insightDates,
	type StoredInsightDay,
	VIEWER_DAYS,
	zoneOr,
} from "./account-insights.ts";
import { connectedDb } from "./connected-db.ts";
import type { StoredFollowDay } from "./follow-series.ts";
import {
	type PageScope,
	readShareRows,
	readViewRows,
	rollUp,
	startOfDay,
	VIEWER,
	viewsBetween,
} from "./insight-rollup.ts";
import { insightModels, readInsightState } from "./insight-store.ts";
import { STATS_TIME_ZONE, statsDayOf, statsWindow } from "./view-stats.ts";

/** Reads the counts of one person for the Insights page. */

/** The newest posts of a person that the page reads views of. */
const POST_CAP = 5000;
const DAY_MS = 86_400_000;

/** Whose insights these are. */
export interface InsightPerson {
	handle: string;
	name: string;
	profileId: unknown;
	userId: string;
	websiteUrl: string | null;
}

interface ProfileRow {
	_id: unknown;
	displayName: string;
	handle: string;
	userId: string;
	websiteUrl?: string;
}

/** The person with this account or this handle, public or not. */
export async function findInsightPerson(
	by: { handle: string } | { userId: string }
): Promise<InsightPerson | null> {
	const { BuilderProfile } = await connectedDb();
	const filter =
		"handle" in by
			? { handle: by.handle.toLowerCase() }
			: { userId: by.userId };
	const profile = (await BuilderProfile.findOne(filter)
		.select("displayName handle userId websiteUrl")
		.lean()) as ProfileRow | null;
	return profile
		? {
				handle: profile.handle,
				name: profile.displayName,
				profileId: profile._id,
				userId: profile.userId,
				websiteUrl: profile.websiteUrl || null,
			}
		: null;
}

const pipeline = (stages: Record<string, unknown>[]) =>
	stages as unknown as PipelineStage[];

/** Different people, the members among them, and where they are. */
interface ViewerRow {
	_id: string | null;
	count: number;
	members: (string | null)[];
}

/** How many different people viewed, per country, and which are members. */
async function viewersIn(
	from: Date,
	to: Date,
	scope: PageScope,
	ownerId: string
) {
	const { ContentView } = await connectedDb();
	const rows = (await ContentView.aggregate(
		pipeline([
			{
				$match: {
					...viewsBetween(from, to, scope),
					userId: { $ne: ownerId },
				},
			},
			{
				$group: {
					_id: VIEWER,
					country: { $max: "$country" },
					userId: { $max: "$userId" },
				},
			},
			{
				$group: {
					_id: "$country",
					count: { $sum: 1 },
					members: { $addToSet: "$userId" },
				},
			},
		])
	).allowDiskUse(true)) as ViewerRow[];
	const members = new Map<string, string | null>();
	const countries = new Map<string, number>();
	let total = 0;
	for (const { _id: country, count, members: ids } of rows) {
		total += count;
		if (country) {
			countries.set(country, count);
		}
		for (const id of ids) {
			if (id) {
				members.set(id, country);
			}
		}
	}
	return { count: total, countries, members };
}

/** How many of these members follow the person, and from which countries. */
async function followersAmong(
	members: ReadonlyMap<string, string | null>,
	target: { targetId: string; targetKind: string }
) {
	const countries = new Map<string, number>();
	if (members.size === 0) {
		return { count: 0, countries };
	}
	const { Follow } = await connectedDb();
	const rows = (await Follow.find({
		...target,
		followerId: { $in: [...members.keys()] },
	})
		.select("followerId")
		.lean()) as unknown as { followerId: string }[];
	for (const { followerId } of rows) {
		const country = members.get(followerId);
		if (country) {
			countries.set(country, (countries.get(country) ?? 0) + 1);
		}
	}
	return { count: rows.length, countries };
}

/** The views per hour of the day in a time zone, 24 numbers. */
async function hoursIn(
	from: Date,
	to: Date,
	scope: PageScope,
	timeZone: string
): Promise<number[]> {
	const { ContentView } = await connectedDb();
	const rows = (await ContentView.aggregate(
		pipeline([
			{ $match: viewsBetween(from, to, scope) },
			{
				$group: {
					_id: { $hour: { date: "$createdAt", timezone: timeZone } },
					count: { $sum: 1 },
				},
			},
		])
	)) as { _id: number; count: number }[];
	const counts = new Map(rows.map((row) => [row._id, row.count]));
	return Array.from({ length: 24 }, (_, hour) => counts.get(hour) ?? 0);
}

/** The replies of others to these posts, per day. */
async function repliesIn(
	from: Date,
	to: Date,
	postIds: unknown[],
	ownerId: string
) {
	const { CommunityPost } = await connectedDb();
	const rows = (await CommunityPost.aggregate(
		pipeline([
			{
				$match: {
					authorId: { $ne: ownerId },
					createdAt: { $gte: from, $lt: to },
					deletedAt: null,
					replyToId: { $in: postIds.map(String) },
					status: "published",
					type: "reply",
				},
			},
			{
				$group: {
					_id: {
						$dateToString: {
							date: "$createdAt",
							format: "%Y-%m-%d",
							timezone: STATS_TIME_ZONE,
						},
					},
					count: { $sum: 1 },
				},
			},
		])
	)) as { _id: string; count: number }[];
	return rows.map((row) => ({ count: row.count, day: row._id }));
}

/** The first day anything of this person was counted, for all time. */
async function firstDayOf(
	person: InsightPerson,
	scope: PageScope
): Promise<string | null> {
	const { ContentView, FollowDay } = await connectedDb();
	const { UserInsightDay } = await insightModels();
	const [day, follow, view] = (await Promise.all([
		UserInsightDay.findOne({ userId: person.userId })
			.sort({ day: 1 })
			.select("day")
			.lean(),
		FollowDay.findOne({ targetId: person.userId, targetKind: "person" })
			.sort({ day: 1 })
			.select("day")
			.lean(),
		ContentView.findOne(viewsBetween(new Date(0), new Date(), scope))
			.sort({ createdAt: 1 })
			.select("createdAt")
			.lean(),
	])) as unknown as [
		{ day: string } | null,
		{ day: string } | null,
		{ createdAt: Date } | null,
	];
	const days = [
		day?.day,
		follow?.day,
		view ? statsDayOf(view.createdAt.getTime()) : null,
	].filter((value): value is string => Boolean(value));
	return days.toSorted()[0] ?? null;
}

const later = (a: string, b: string) => (a > b ? a : b);

/** The numbers of one person over a range, with the hours in `timeZone`. */
export async function loadAccountInsights(
	person: InsightPerson,
	{ range, timeZone }: { range: InsightRange; timeZone: string | undefined },
	now = Date.now()
): Promise<AccountInsights> {
	const { CommunityPost, Follow, FollowDay } = await connectedDb();
	const { UserInsightDay } = await insightModels();
	const { userId } = person;
	const posts = (await CommunityPost.find({ authorId: userId })
		.sort({ createdAt: -1 })
		.limit(POST_CAP)
		.select("_id")
		.lean()) as unknown as { _id: unknown }[];
	const scope: PageScope = {
		postIds: posts.map((post) => post._id),
		profileId: person.profileId,
	};
	const [state, firstDay] = await Promise.all([
		readInsightState(),
		range === "all" ? firstDayOf(person, scope) : null,
	]);
	const today = statsDayOf(now);
	const { before, dates } = insightDates(range, firstDay, now);
	const oldest = before[0] ?? dates[0] ?? today;
	const keptFrom = statsWindow(VIEWER_DAYS, now).dates[0] ?? today;
	const viewersFrom = later(dates[0] ?? today, keptFrom);
	const rolledThrough = state?.rolledThrough ?? null;
	const liveFrom = rolledThrough
		? new Date(startOfDay(rolledThrough).getTime() + DAY_MS)
		: startOfDay(keptFrom);
	const end = new Date(now + 1);
	const zone = zoneOr(timeZone, STATS_TIME_ZONE);
	const [beforeFrom] = before;
	const target = { targetId: userId, targetKind: "person" };
	const [
		stored,
		follows,
		followersNow,
		views,
		shares,
		replies,
		viewers,
		viewersBefore,
		hours,
	] = await Promise.all([
		UserInsightDay.find({ day: { $gte: oldest }, userId }).lean(),
		FollowDay.find({ ...target, day: { $gte: oldest } })
			.select("day follows unfollows")
			.lean(),
		Follow.countDocuments(target),
		readViewRows(liveFrom, end, scope),
		readShareRows(liveFrom, end, scope),
		repliesIn(startOfDay(oldest), end, scope.postIds, userId),
		viewersIn(startOfDay(viewersFrom), end, scope, userId),
		beforeFrom && beforeFrom >= keptFrom
			? viewersIn(
					startOfDay(beforeFrom),
					startOfDay(viewersFrom),
					scope,
					userId
				)
			: null,
		hoursIn(startOfDay(viewersFrom), end, scope, zone),
	]);
	const followers = await followersAmong(viewers.members, target);
	return accountInsightsOf({
		before,
		countedSince: state?.countedSince ?? today,
		dates,
		followersNow,
		follows: follows as unknown as StoredFollowDay[],
		followsSince: state?.followsSince ?? state?.countedSince ?? null,
		handle: person.handle,
		hours,
		live: rollUp(views, shares, () => userId),
		name: person.name,
		range,
		replies,
		rolledThrough,
		stored: stored as unknown as StoredInsightDay[],
		timeZone: zone,
		viewers: {
			before: viewersBefore?.count ?? null,
			countries: viewers.countries,
			followerCountries: followers.countries,
			followers: followers.count,
			now: viewers.count,
		},
		viewersFrom,
		viewsSince: state?.viewsSince ?? state?.countedSince ?? today,
		websiteUrl: person.websiteUrl,
	});
}
