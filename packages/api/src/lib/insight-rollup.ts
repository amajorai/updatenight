import type { PipelineStage } from "mongoose";
import { connectedDb } from "./connected-db.ts";
import {
	ensureInsightState,
	insightModels,
	STATE_ID,
} from "./insight-store.ts";
import { STATS_TIME_ZONE, statsDayOf, statsWindow } from "./view-stats.ts";

/**
 * Turns the views and shares of a day into one small record per person, once
 * the day is over. The views themselves go after 90 days; the counts stay.
 * A day written twice has the same numbers, so a stopped run starts again.
 */

/** Views reach back 90 days; the oldest day may be cut, so 89 whole ones. */
const KEPT_DAYS = 89;
/** A view of the last seconds of a day may still be on its way. */
const SETTLE_MS = 10 * 60_000;
const DAY_MS = 86_400_000;
const WRITE_BATCH = 500;

/** The views of one page by one viewer on one day. */
export interface ViewRow {
	day: string;
	kind: "post" | "profile";
	targetId: string;
	userId: string | null;
	viewer: string;
	views: number;
}

/** A post shared by one member on one day. */
export interface ShareRow {
	day: string;
	targetId: string;
	userId: string;
}

export interface RolledDay {
	day: string;
	postViews: number;
	profileViews: number;
	shares: number;
	userId: string;
	viewers: number;
}

/**
 * The counts per person and day. `ownerOf` says whose page it is; pages
 * without an owner and people on their own pages do not count.
 */
export function rollUp(
	views: readonly ViewRow[],
	shares: readonly ShareRow[],
	ownerOf: (targetId: string) => string | undefined
): RolledDay[] {
	const days = new Map<string, RolledDay & { seen: Set<string> }>();
	const dayOf = (userId: string, day: string) => {
		const key = `${day}:${userId}`;
		let found = days.get(key);
		if (!found) {
			found = {
				day,
				postViews: 0,
				profileViews: 0,
				seen: new Set(),
				shares: 0,
				userId,
				viewers: 0,
			};
			days.set(key, found);
		}
		return found;
	};
	for (const row of views) {
		const owner = ownerOf(row.targetId);
		if (owner && owner !== row.userId) {
			const day = dayOf(owner, row.day);
			day[row.kind === "post" ? "postViews" : "profileViews"] += row.views;
			day.seen.add(row.viewer);
		}
	}
	for (const row of shares) {
		const owner = ownerOf(row.targetId);
		if (owner && owner !== row.userId) {
			dayOf(owner, row.day).shares += 1;
		}
	}
	return [...days.values()].map(({ seen, ...day }) => ({
		...day,
		viewers: seen.size,
	}));
}

/** The pages of one owner; without it the pages of everybody count. */
export interface PageScope {
	postIds: unknown[];
	profileId: unknown;
}

type Stage = Record<string, unknown>;
const pipeline = (stages: Stage[]) => stages as unknown as PipelineStage[];

/** Who viewed: the hashed identity, as in the view stats. */
export const VIEWER = {
	$ifNull: [
		"$ipHash",
		{ $ifNull: [{ $toString: "$userId" }, { $toString: "$_id" }] },
	],
};

const DAY = {
	$dateToString: {
		date: "$createdAt",
		format: "%Y-%m-%d",
		timezone: STATS_TIME_ZONE,
	},
};

/** The filter of the views of posts and profiles in a span of time. */
export const viewsBetween = (from: Date, to: Date, scope?: PageScope) => ({
	createdAt: { $gte: from, $lt: to },
	...(scope
		? {
				$or: [
					{ kind: "post", targetId: { $in: scope.postIds } },
					{ kind: "profile", targetId: scope.profileId },
				],
			}
		: { kind: { $in: ["post", "profile"] } }),
});

export async function readViewRows(
	from: Date,
	to: Date,
	scope?: PageScope
): Promise<ViewRow[]> {
	const { ContentView } = await connectedDb();
	return (await ContentView.aggregate(
		pipeline([
			{ $match: viewsBetween(from, to, scope) },
			{
				$group: {
					_id: {
						day: DAY,
						kind: "$kind",
						targetId: { $toString: "$targetId" },
						viewer: VIEWER,
					},
					userId: { $max: "$userId" },
					views: { $sum: 1 },
				},
			},
			{
				$project: {
					_id: 0,
					day: "$_id.day",
					kind: "$_id.kind",
					targetId: "$_id.targetId",
					userId: 1,
					viewer: "$_id.viewer",
					views: 1,
				},
			},
		])
	).allowDiskUse(true)) as ViewRow[];
}

export async function readShareRows(
	from: Date,
	to: Date,
	scope?: PageScope
): Promise<ShareRow[]> {
	const { FeedSignal } = await connectedDb();
	return (await FeedSignal.aggregate(
		pipeline([
			{
				$match: {
					action: "share",
					createdAt: { $gte: from, $lt: to },
					targetType: "post",
					...(scope ? { targetId: { $in: scope.postIds.map(String) } } : {}),
				},
			},
			{
				$group: {
					_id: { day: DAY, targetId: "$targetId", userId: "$userId" },
				},
			},
			{ $replaceRoot: { newRoot: "$_id" } },
		])
	)) as ShareRow[];
}

async function ownersOf(views: ViewRow[], shares: ShareRow[]) {
	const { BuilderProfile, CommunityPost } = await connectedDb();
	const { isObjectId } = await import("@updatenight/db/object-id");
	const ids = (rows: { targetId: string }[]) => [
		...new Set(rows.map((row) => row.targetId).filter(isObjectId)),
	];
	const [posts, profiles] = (await Promise.all([
		CommunityPost.find({
			_id: {
				$in: ids([...views.filter((row) => row.kind === "post"), ...shares]),
			},
		})
			.select("authorId")
			.lean(),
		BuilderProfile.find({
			_id: { $in: ids(views.filter((row) => row.kind === "profile")) },
		})
			.select("userId")
			.lean(),
	])) as unknown as [
		{ _id: unknown; authorId: string }[],
		{ _id: unknown; userId: string }[],
	];
	return new Map([
		...posts.map((post) => [String(post._id), post.authorId] as const),
		...profiles.map(
			(profile) => [String(profile._id), profile.userId] as const
		),
	]);
}

/** The finished days that are not in the daily counts yet, oldest first. */
export function daysToRoll(
	rolledThrough: string | null,
	now: number
): string[] {
	const lastDone = statsDayOf(now - SETTLE_MS - DAY_MS);
	return statsWindow(KEPT_DAYS + 1, now).dates.filter(
		(day) => day <= lastDone && (!rolledThrough || day > rolledThrough)
	);
}

/** The first moment of a day in Singapore. */
export const startOfDay = (day: string) =>
	new Date(Date.parse(`${day}T00:00:00+08:00`));

async function rollDay(day: string): Promise<number> {
	const { UserInsightDay } = await insightModels();
	const from = startOfDay(day);
	const to = new Date(from.getTime() + DAY_MS);
	const [views, shares] = await Promise.all([
		readViewRows(from, to),
		readShareRows(from, to),
	]);
	const owners = await ownersOf(views, shares);
	const rows = rollUp(views, shares, (id) => owners.get(id));
	for (let start = 0; start < rows.length; start += WRITE_BATCH) {
		await UserInsightDay.bulkWrite(
			rows
				.slice(start, start + WRITE_BATCH)
				.map(({ userId, day: date, ...counts }) => ({
					updateOne: {
						filter: { day: date, userId },
						update: { $set: counts },
						upsert: true,
					},
				}))
		);
	}
	return rows.length;
}

/** Writes every finished day that is missing. Safe to run at any time. */
export async function rollUpInsights(
	now = Date.now()
): Promise<{ days: number; people: number }> {
	const state = await ensureInsightState(now);
	const { InsightState } = await insightModels();
	const days = daysToRoll(state.rolledThrough, now);
	let people = 0;
	for (const day of days) {
		people += await rollDay(day);
		await InsightState.updateOne(
			{ _id: STATE_ID },
			{ $max: { rolledThrough: day } }
		);
	}
	return { days: days.length, people };
}
