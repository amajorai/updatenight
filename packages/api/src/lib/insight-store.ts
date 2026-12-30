import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type { InsightSource } from "@updatenight/types/account-insights";
import { connectedDb } from "./connected-db.ts";
import { statsDayOf } from "./view-stats.ts";
import { collections, hash } from "./write-budgets.ts";

/** The daily counts of Insights and the days they began (UserInsightDay). */

export const STATE_ID = "insights";

export interface InsightStateRecord {
	countedSince: string;
	followsSince: string | null;
	/** The last day whose views are in the daily counts. */
	rolledThrough: string | null;
	viewsSince: string | null;
}

export type InsightCounter =
	| "likes"
	| "linkClicks"
	| `sources.${InsightSource}`;

export async function insightModels() {
	await connectedDb();
	return await import("@updatenight/db/models/user-insight-day.model");
}

export async function readInsightState(): Promise<InsightStateRecord | null> {
	const { InsightState } = await insightModels();
	return (await InsightState.findById(
		STATE_ID
	).lean()) as InsightStateRecord | null;
}

/**
 * Writes down, once, from which day everything counts. Later calls change
 * nothing.
 */
export async function ensureInsightState(
	now = Date.now()
): Promise<InsightStateRecord> {
	const known = await readInsightState();
	if (known) {
		return known;
	}
	const { ContentView, FollowDay } = await connectedDb();
	const { InsightState } = await insightModels();
	const [view, follow] = (await Promise.all([
		ContentView.findOne().sort({ createdAt: 1 }).select("createdAt").lean(),
		FollowDay.findOne().sort({ day: 1 }).select("day").lean(),
	])) as unknown as [{ createdAt: Date } | null, { day: string } | null];
	const first: InsightStateRecord = {
		countedSince: statsDayOf(now),
		followsSince: follow?.day ?? null,
		rolledThrough: null,
		viewsSince: view ? statsDayOf(view.createdAt.getTime()) : null,
	};
	try {
		await InsightState.updateOne(
			{ _id: STATE_ID },
			{ $setOnInsert: first },
			{ upsert: true }
		);
	} catch (error) {
		// Two servers began at the same moment: the other one wrote it.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
	}
	return (await readInsightState()) ?? first;
}

/** Adds one to a count of a person's day. */
export async function countForDay(
	userId: string,
	counter: InsightCounter,
	now: number
): Promise<void> {
	const { UserInsightDay } = await insightModels();
	const filter = { day: statsDayOf(now), userId };
	const add = { $inc: { [counter]: 1 } };
	try {
		await UserInsightDay.updateOne(filter, add, { upsert: true });
	} catch (error) {
		// Two first counts of a day raced on the upsert; the record exists now.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		await UserInsightDay.updateOne(filter, add);
	}
}

/** Whether this key is new. Only its hash is kept, and only for `keepMs`. */
export async function firstInsight(
	key: string,
	now: number,
	keepMs: number
): Promise<boolean> {
	const { connectMongo } = await import("@updatenight/db");
	await collections();
	const mongo = await connectMongo();
	try {
		const result = await mongo.connection
			.getClient()
			.db()
			.collection<{ _id: string; expiresAt: Date }>("public_view_uniqueness")
			.updateOne(
				{ _id: hash(key) },
				{ $setOnInsert: { expiresAt: new Date(now + keepMs) } },
				{ upsert: true }
			);
		return Boolean(result.upsertedCount);
	} catch (error) {
		// The same visit twice at once: the other one is counted.
		if (isDuplicateKeyError(error)) {
			return false;
		}
		throw error;
	}
}
