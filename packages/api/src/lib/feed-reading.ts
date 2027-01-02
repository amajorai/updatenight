import type { CommunityPostRecord, FeedReadingRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import {
	CONTINUE_NEW_MIN,
	CONTINUE_ROWS_MAX,
	READING_KEEP_MS,
	type ReadingInput,
	type ReadingMarks,
	type ReadingSince,
	type ReadingTab,
} from "@updatenight/types";
import { LISTED } from "../routes/community-visibility.ts";
import { THREAD_STARTS } from "./community-threads.ts";
import { connectedDb } from "./connected-db.ts";
import { notReported, reportedPostIds } from "./reported-posts.ts";

/**
 * Where a member stopped reading in a tab of the home feed. The rules and
 * their numbers are in packages/types/src/feed-reading.ts.
 */

/** The places kept for a tab, or null without one or with one too old. */
export async function readingPlace(
	userId: string,
	tab: ReadingTab
): Promise<ReadingMarks | null> {
	const { FeedReading } = await connectedDb();
	const kept = await FeedReading.findOne({
		readAt: { $gt: new Date(Date.now() - READING_KEEP_MS) },
		tab,
		userId,
	}).lean<FeedReadingRecord | null>();
	return kept
		? {
				newest: { at: kept.newestAt.toISOString(), id: kept.newestId },
				stopped: { at: kept.stoppedAt.toISOString(), id: kept.stoppedId },
			}
		: null;
}

/** Keeps the places, unless another device read later. Answers what is kept. */
export async function keepReadingPlace(
	userId: string,
	{ ago, newest, stopped, tab }: ReadingInput
): Promise<ReadingMarks | null> {
	const { FeedReading } = await connectedDb();
	const readAt = new Date(Date.now() - ago);
	const places = {
		newestAt: new Date(newest.at),
		newestId: newest.id,
		readAt,
		stoppedAt: new Date(stopped.at),
		stoppedId: stopped.id,
	};
	const moved = await FeedReading.updateOne(
		{ readAt: { $lte: readAt }, tab, userId },
		{ $set: places }
	);
	if (moved.matchedCount === 0) {
		try {
			// The first place of this tab; one that was read later stays.
			await FeedReading.updateOne(
				{ tab, userId },
				{ $setOnInsert: places },
				{ upsert: true }
			);
		} catch (error) {
			// Two devices at once: the other one made the row.
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
		}
	}
	return await readingPlace(userId, tab);
}

type PlacedPost = Pick<CommunityPostRecord, "_id" | "createdAt">;

/**
 * What came into Recent since the newest post seen, and the post to go back
 * to: the first one still there for this reader at or below the time where
 * reading stopped. Own posts are never new and never the place.
 */
export async function readingSince(
	{ newest, stopped }: { newest: Date; stopped: Date },
	userId: string | undefined
): Promise<ReadingSince> {
	const { CommunityPost } = await connectedDb();
	const listed = {
		...LISTED,
		...THREAD_STARTS,
		...notReported(await reportedPostIds(userId)),
	};
	const others = userId ? { authorId: { $ne: userId } } : {};
	const [newer, found] = await Promise.all([
		CommunityPost.countDocuments(
			{ ...listed, ...others, createdAt: { $gt: newest } },
			{ limit: CONTINUE_NEW_MIN }
		),
		CommunityPost.find({
			...listed,
			...others,
			createdAt: { $lte: stopped },
		})
			.sort({ createdAt: -1 })
			.limit(1)
			.select("createdAt")
			.lean<PlacedPost[]>(),
	]);
	const count = Math.min(newer, CONTINUE_NEW_MIN);
	const [post] = found;
	if (!post) {
		return { above: 0, count, stopped: null };
	}
	const above = await CommunityPost.countDocuments(
		{ ...listed, createdAt: { $gt: post.createdAt } },
		{ limit: CONTINUE_ROWS_MAX }
	);
	return {
		above: Math.min(above, CONTINUE_ROWS_MAX),
		count,
		stopped: { at: post.createdAt.toISOString(), id: post._id.toString() },
	};
}
