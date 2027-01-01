import { serverStop } from "@updatenight/config/server-stop";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { connectedDb } from "../connected-db.ts";
import { type StoredFollow, topicsOf } from "../follow-topics.ts";
import { countTopicRows } from "../following-topics.ts";
import { reportedPostIds } from "../reported-posts.ts";
import { alertsOn, availableAlertTypes } from "./config.ts";
import { deliverAlert, outcomeOf } from "./deliver.ts";
import { membersWithAlerts } from "./store.ts";
import {
	type SummaryDay,
	type SummaryReader,
	sendTopicSummaries,
	type TopicSummaryDeps,
} from "./topic-summary.ts";

/**
 * The daily topic summaries (topic-summary.ts) against the database. What a
 * member got stays on their alert settings, as the day of the last summary.
 */

/** Tries to send one summary, this long apart. */
export const SUMMARY_TRIES = 5;
const TRY_AGAIN_MS = 15 * 60 * 1000;

/** Takes a member's day; false when it was taken, unless it is due again. */
export async function claimSummary(
	userId: string,
	day: string,
	now: Date
): Promise<boolean> {
	const { AlertSettings } = await connectedDb();
	try {
		// A member who never changed an alert has no settings yet.
		await AlertSettings.updateOne(
			{ userId },
			{ $setOnInsert: { userId } },
			{ upsert: true }
		);
	} catch (error) {
		// Two first writes raced on the upsert; the record exists now.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
	}
	const taken = await AlertSettings.updateOne(
		{ topicSummaryDay: { $ne: day }, userId },
		{
			$set: { topicSummaryDay: day },
			$unset: { topicSummaryAgain: "", topicSummaryTries: "" },
		}
	);
	if (taken.modifiedCount === 1) {
		return true;
	}
	const again = await AlertSettings.updateOne(
		{ topicSummaryAgain: { $lte: now }, topicSummaryDay: day, userId },
		{ $unset: { topicSummaryAgain: "" } }
	);
	return again.modifiedCount === 1;
}

/** Marks a summary that failed for a later run, until the last try. */
export async function giveSummaryBack(
	userId: string,
	day: string,
	now: Date
): Promise<void> {
	const { AlertSettings } = await connectedDb();
	await AlertSettings.updateOne(
		{
			$or: [
				{ topicSummaryTries: null },
				{ topicSummaryTries: { $lt: SUMMARY_TRIES - 1 } },
			],
			topicSummaryDay: day,
			userId,
		},
		{
			$inc: { topicSummaryTries: 1 },
			$set: { topicSummaryAgain: new Date(now.getTime() + TRY_AGAIN_MS) },
		}
	);
}

/** Who turned a summary on before this day ended and is not done with it. */
export async function summaryReaders(
	day: SummaryDay,
	now: Date
): Promise<SummaryReader[]> {
	const { AlertSettings, Follow } = await connectedDb();
	const [rows, done] = await Promise.all([
		Follow.find({ dailySince: { $lt: day.before } })
			.sort({ createdAt: -1, _id: -1 })
			.select("followerId targetKind targetId")
			.lean() as unknown as Promise<(StoredFollow & { followerId: string })[]>,
		AlertSettings.distinct("userId", {
			$or: [{ topicSummaryAgain: null }, { topicSummaryAgain: { $gt: now } }],
			topicSummaryDay: day.day,
		}),
	]);
	const finished = new Set(done.map(String));
	const byReader = Map.groupBy(
		rows.filter((row) => !finished.has(row.followerId)),
		(row) => row.followerId
	);
	return [...byReader].map(([userId, follows]) => ({
		topics: topicsOf(follows),
		userId,
	}));
}

function logFailure(error: unknown): void {
	const name = error instanceof Error ? error.name : "error";
	console.error(`[alerts] topic summaries failed: ${name}`);
}

const defaultDeps: TopicSummaryDeps = {
	channelsOn: () => alertsOn() && availableAlertTypes().includes("topic"),
	claim: claimSummary,
	// Everything new under the topics, also what the reader sees through a
	// person or a publisher; only their own posts are no news to them.
	count: async ({ topics, userId }, span) =>
		await countTopicRows(
			{
				hidden: await reportedPostIds(userId),
				people: [],
				publishers: [],
				topics,
				userId,
			},
			span
		),
	deliver: async (userId, message) =>
		outcomeOf(await deliverAlert(userId, message)),
	giveBack: giveSummaryBack,
	logFailure,
	reachable: membersWithAlerts,
	readers: summaryReaders,
	stopping: serverStop.stopping,
};

/** Sends the daily summaries that are due, without ever throwing. */
export function alertTopicSummaries(): void {
	serverStop
		.hold("topic summaries", () => sendTopicSummaries(defaultDeps, new Date()))
		.catch(logFailure);
}
