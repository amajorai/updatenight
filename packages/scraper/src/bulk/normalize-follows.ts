/**
 * Moves the follows of a tag to its main form, for when two tags are merged
 * (normalize-tags.ts runs it). A person who followed both spellings keeps one
 * follow, with its daily summary if either had one. Like the tags it only
 * reports unless it is told to write, and a second run finds nothing.
 */
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { canonicalTag } from "@updatenight/types/tags";
import type { Model } from "./deps.ts";

interface FollowRow {
	_id: unknown;
	dailySince?: Date | null;
	followerId: string;
	targetId: string;
}

/** Moves one follow, or drops it when the person follows the main form. */
async function moveFollow(
	Follow: Model,
	row: FollowRow,
	tag: string
): Promise<"joined" | "moved"> {
	try {
		await Follow.updateOne(
			{ _id: row._id },
			{ $set: { targetId: tag } },
			{ timestamps: false }
		);
		return "moved";
	} catch (error) {
		// One person has one follow per tag: this one is there already.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
	}
	if (row.dailySince) {
		await Follow.updateOne(
			{
				dailySince: { $exists: false },
				followerId: row.followerId,
				targetId: tag,
				targetKind: "tag",
			},
			{ $set: { dailySince: row.dailySince } },
			{ timestamps: false }
		);
	}
	await Follow.deleteOne({ _id: row._id });
	return "joined";
}

/** Returns how many follows had an old spelling. */
export async function normalizeFollows(
	{ Follow, log }: { Follow: Model; log: (line: string) => void },
	write = false
): Promise<number> {
	const rows: FollowRow[] = await Follow.find({ targetKind: "tag" })
		.select({ dailySince: 1, followerId: 1, targetId: 1 })
		.sort({ _id: 1 })
		.lean();
	const old = rows.flatMap((row) => {
		const tag = canonicalTag(row.targetId);
		return tag && tag !== row.targetId ? [{ row, tag }] : [];
	});
	log(
		`normalize-tags: ${old.length} of ${rows.length} tag follows have an old spelling`
	);
	if (!write) {
		return old.length;
	}
	for (const { row, tag } of old) {
		const done = await moveFollow(Follow, row, tag);
		log(
			`normalize-tags: ${done} follow ${String(row._id)}: ${row.targetId} -> ${tag}`
		);
	}
	return old.length;
}
