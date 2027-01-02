/**
 * Moves the follows of a tag to its main form, for when two tags are merged
 * (normalize-tags.ts runs it). A person who followed both spellings keeps one
 * follow, with its daily summary if either had one. Like the tags it only
 * reports unless it is told to write, and a second run finds nothing. Every
 * follow it writes gets a line with the whole follow as it was: `--undo` reads
 * those lines and gives each person back the follow they had.
 */
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { canonicalTag } from "@updatenight/types/tags";
import type { Model } from "./deps.ts";

interface FollowsDeps {
	Follow: Model;
	log: (line: string) => void;
}

interface FollowRow {
	_id: unknown;
	createdAt?: Date;
	dailySince?: Date | null;
	followerId: string;
	targetId: string;
}

/** A follow as it was before the merge, and what the merge did with it. */
export interface MergedFollow {
	createdAt?: string;
	dailySince?: string;
	/**
	 * Moved: the follow itself went to the main form. Joined: the person
	 * followed the main form already, and this one was deleted.
	 */
	done: "joined" | "moved";
	follower: string;
	from: string;
	/** The follow of the main form got the daily summary of the deleted one. */
	gaveDaily?: boolean;
	id: string;
	to: string;
}

const MERGED_RE = /normalize-tags: (joined|moved) follow (\{.*\})$/;

function logMerged(
	log: FollowsDeps["log"],
	{ done, ...follow }: MergedFollow
): void {
	log(`normalize-tags: ${done} follow ${JSON.stringify(follow)}`);
}

/** The one follow a person has of a tag. */
const followOf = (followerId: string, tag: string) => ({
	followerId,
	targetId: tag,
	targetKind: "tag",
});

/** Changes a follow; false when the person has one of that tag already. */
async function unlessDouble(change: () => Promise<boolean>): Promise<boolean> {
	try {
		return await change();
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			return false;
		}
		throw error;
	}
}

/** Moves one follow, or drops it when the person follows the main form. */
async function mergeFollow(
	{ Follow, log }: FollowsDeps,
	row: FollowRow,
	tag: string
): Promise<void> {
	const before = {
		...(row.createdAt ? { createdAt: row.createdAt.toISOString() } : {}),
		...(row.dailySince ? { dailySince: row.dailySince.toISOString() } : {}),
		follower: row.followerId,
		from: row.targetId,
		id: String(row._id),
		to: tag,
	};
	const old = { _id: row._id, targetId: row.targetId };
	const moved = await unlessDouble(async () => {
		const result = await Follow.updateOne(
			old,
			{ $set: { targetId: tag } },
			{ timestamps: false }
		);
		return result.matchedCount > 0;
	});
	if (moved) {
		logMerged(log, { done: "moved", ...before });
		return;
	}
	// Not moved: the person follows the main form too, or has just unfollowed
	// one of the two. Then there is nothing to join.
	const kept: FollowRow | null = await Follow.findOne(
		followOf(row.followerId, tag)
	).lean();
	if (!(kept && (await Follow.exists(old)))) {
		return;
	}
	const gaveDaily = Boolean(row.dailySince && !kept.dailySince);
	// The line comes before the delete, so a run that stops here loses nothing.
	logMerged(log, { done: "joined", ...before, gaveDaily });
	if (gaveDaily) {
		await Follow.updateOne(
			{ _id: kept._id, dailySince: { $exists: false } },
			{ $set: { dailySince: row.dailySince } },
			{ timestamps: false }
		);
	}
	await Follow.deleteOne({ _id: row._id });
}

/** Returns how many follows had an old spelling. */
export async function normalizeFollows(
	{ Follow, log }: FollowsDeps,
	write = false
): Promise<number> {
	const rows: FollowRow[] = await Follow.find({ targetKind: "tag" })
		.select({ createdAt: 1, dailySince: 1, followerId: 1, targetId: 1 })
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
		await mergeFollow({ Follow, log }, row, tag);
	}
	return old.length;
}

/** The follows of a kept output, the last one first. Other lines are skipped. */
export function parseFollowLog(text: string): MergedFollow[] {
	const follows: MergedFollow[] = [];
	for (const line of text.split("\n")) {
		const match = MERGED_RE.exec(line.trimEnd());
		if (match) {
			const [, done, follow] = match;
			follows.push({ ...JSON.parse(follow as string), done });
		}
	}
	return follows.reverse();
}

/** Makes a deleted follow again, with its own id and dates. */
function makeAgain(Follow: Model, merged: MergedFollow): Promise<boolean> {
	const { createdAt, dailySince, follower, from, id } = merged;
	return unlessDouble(async () => {
		const result = await Follow.updateOne(
			{ _id: id },
			{
				$setOnInsert: {
					...followOf(follower, from),
					...(createdAt ? { createdAt: new Date(createdAt) } : {}),
					...(dailySince ? { dailySince: new Date(dailySince) } : {}),
				},
			},
			{ timestamps: false, upsert: true }
		);
		return result.upsertedCount > 0;
	});
}

/** Takes a moved follow back to the old spelling, with its daily summary. */
function moveBack(Follow: Model, merged: MergedFollow): Promise<boolean> {
	const { dailySince, from, id, to } = merged;
	return unlessDouble(async () => {
		const result = await Follow.updateOne(
			{ _id: id, targetId: to },
			dailySince
				? { $set: { dailySince: new Date(dailySince), targetId: from } }
				: { $set: { targetId: from }, $unset: { dailySince: 1 } },
			{ timestamps: false }
		);
		return result.matchedCount > 0;
	});
}

/** Gives one person their follow back; false when there is nothing to give. */
async function undoFollow(
	Follow: Model,
	merged: MergedFollow
): Promise<boolean> {
	if (merged.done === "moved" && (await moveBack(Follow, merged))) {
		return true;
	}
	// From here on the follow of the main form is the person's own: made before
	// the merge, or new since. It stays. Who has none stopped following.
	const kept = followOf(merged.follower, merged.to);
	if (!(await Follow.exists(kept))) {
		return false;
	}
	const made = await makeAgain(Follow, merged);
	if (merged.gaveDaily && merged.dailySince) {
		// Only the daily summary of the merge: one turned on since has its own date.
		await Follow.updateOne(
			{ ...kept, dailySince: new Date(merged.dailySince) },
			{ $unset: { dailySince: 1 } },
			{ timestamps: false }
		);
	}
	return made;
}

/** Gives back the follows of a kept output, but not to who unfollowed since. */
export async function undoNormalizeFollows(
	{ Follow, log }: FollowsDeps,
	text: string,
	write = false
): Promise<{ found: number; undone: number }> {
	const follows = parseFollowLog(text);
	if (!write) {
		log(
			`normalize-tags: dry run, nothing written; --write would give back ${follows.length} follows`
		);
		return { found: follows.length, undone: 0 };
	}
	let undone = 0;
	for (const merged of follows) {
		if (await undoFollow(Follow, merged)) {
			undone += 1;
		}
	}
	log(
		`normalize-tags: gave back ${undone} follows, left ${follows.length - undone} that are back already or ended since`
	);
	return { found: follows.length, undone };
}
