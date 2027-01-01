import type { FollowTopicRef } from "@updatenight/types";
import { type AlertMessage, buildAlert, type SendOutcome } from "./messages.ts";

/**
 * The daily summary of followed topics: one alert a day per member, with how
 * many things came out under all topics they turned it on for. It counts the
 * 24 hours up to nine in the morning in Singapore and is sent after that.
 * Safe to run often and on two servers at once: a member's day is claimed
 * before anything is sent, and given back when the alert could not be sent.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Nine in Singapore is one o'clock UTC, all year. */
const SUMMARY_AT_MS = HOUR_MS;
/** A server that starts late still sends, but not into the night. */
const SEND_FOR_MS = 12 * HOUR_MS;
const PEOPLE_BATCH = 20;

/** The day a summary is about. */
export interface SummaryDay {
	before: Date;
	/** YYYY-MM-DD */
	day: string;
	from: Date;
}

/** The summary to send now; null outside the hours for it. */
export function summaryDay(now: Date): SummaryDay | null {
	const since = (now.getTime() - SUMMARY_AT_MS) % DAY_MS;
	if (since > SEND_FOR_MS) {
		return null;
	}
	const before = new Date(now.getTime() - since);
	return {
		before,
		day: before.toISOString().slice(0, 10),
		from: new Date(before.getTime() - DAY_MS),
	};
}

/** A member and the topics they want a summary of. */
export interface SummaryReader {
	topics: FollowTopicRef[];
	userId: string;
}

export interface TopicSummaryDeps {
	/** True when Telegram, the browser or the phone app sends alerts. */
	channelsOn: () => boolean;
	/** True for the one caller that may send this member this day. */
	claim: (userId: string, day: string, now: Date) => Promise<boolean>;
	count: (reader: SummaryReader, day: SummaryDay) => Promise<number>;
	deliver: (userId: string, message: AlertMessage) => Promise<SendOutcome>;
	/** Lets a later run try again, a few times. */
	giveBack: (userId: string, day: string, now: Date) => Promise<void>;
	logFailure: (error: unknown) => void;
	/** The members with a linked chat, a browser or a phone that gets alerts. */
	reachable: () => Promise<string[]>;
	/** Who wants a summary of this day and did not get it yet. */
	readers: (day: SummaryDay, now: Date) => Promise<SummaryReader[]>;
	/** Whether the server stops: nobody else is told then. */
	stopping?: () => boolean;
}

async function sendSummary(
	reader: SummaryReader,
	day: SummaryDay,
	deps: TopicSummaryDeps
): Promise<SendOutcome> {
	const count = await deps.count(reader, day);
	if (count === 0) {
		return "skipped";
	}
	return await deps.deliver(
		reader.userId,
		buildAlert({ count, day: day.day, topics: reader.topics, type: "topic" })
	);
}

async function tellReader(
	reader: SummaryReader,
	day: SummaryDay,
	now: Date,
	deps: TopicSummaryDeps
): Promise<void> {
	if (!(await deps.claim(reader.userId, day.day, now))) {
		return;
	}
	let outcome: SendOutcome = "failed";
	try {
		outcome = await sendSummary(reader, day, deps);
	} catch (error) {
		deps.logFailure(error);
	}
	if (outcome === "failed") {
		await deps.giveBack(reader.userId, day.day, now);
	}
}

export async function sendTopicSummaries(
	deps: TopicSummaryDeps,
	now: Date
): Promise<void> {
	const day = summaryDay(now);
	if (!(day && deps.channelsOn())) {
		return;
	}
	const readers = await deps.readers(day, now);
	if (readers.length === 0) {
		return;
	}
	const canReach = new Set(await deps.reachable());
	const people = readers.filter(({ userId }) => canReach.has(userId));
	for (let start = 0; start < people.length; start += PEOPLE_BATCH) {
		if (deps.stopping?.()) {
			// The others are still unclaimed: the next server tells them.
			return;
		}
		const results = await Promise.allSettled(
			people
				.slice(start, start + PEOPLE_BATCH)
				.map((reader) => tellReader(reader, day, now, deps))
		);
		for (const result of results) {
			if (result.status === "rejected") {
				deps.logFailure(result.reason);
			}
		}
	}
}
