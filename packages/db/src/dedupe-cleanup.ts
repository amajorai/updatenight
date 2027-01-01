import { canonicalizeUrl } from "@updatenight/types/canonical-url";
import {
	type EntryMerge,
	type FlaggedEntry,
	type PlanEntry,
	type PlanStory,
	planEntryCleanup,
	planNewsCleanup,
	type StoryMerge,
} from "./dedupe-plan.ts";
import { isDuplicateKeyError } from "./duplicate-key.ts";
import { Entry } from "./models/entry.model.ts";
import { News } from "./models/news.model.ts";

/**
 * The duplicate and junk cleanup of the directory and the news feed. A dry
 * run (the default) only reports; `apply` archives repeats into the entry or
 * story they repeat and archives clear junk. Nothing is deleted, and every
 * archived repeat keeps a pointer to the one it was merged into, so its old
 * address still leads somewhere.
 */

const SAMPLE_LIMIT = 40;

export interface CleanupOptions {
	apply?: boolean;
}

export interface CleanupReport {
	applied: boolean;
	entries: {
		scanned: number;
		duplicateGroups: number;
		duplicatesArchived: number;
		heldGroups: number;
		junkArchived: number;
		junkByReason: Record<string, number>;
		review: number;
		reviewByReason: Record<string, number>;
		keysSet: number;
		keyConflicts: number;
	};
	news: {
		scanned: number;
		duplicateGroups: number;
		duplicatesArchived: number;
	};
	/** Public names and addresses only, for the person who checks the plan. */
	samples: {
		duplicates: string[];
		held: string[];
		junk: string[];
		review: string[];
		stories: string[];
	};
}

function idOf(value: unknown): string {
	return String(value);
}

function entryLabel(entry: PlanEntry): string {
	return `${entry.kind}/${entry.slug} (${entry.status})`;
}

function mergeLabel(merge: EntryMerge): string {
	return `${entryLabel(merge.keep)} <- ${merge.archive.map(entryLabel).join(", ")}`;
}

function flaggedLabel(flagged: FlaggedEntry): string {
	return `${entryLabel(flagged.entry)} "${flagged.entry.name}": ${flagged.reasons.join("+")}`;
}

function storyLabel(merge: StoryMerge): string {
	const line = (story: PlanStory) =>
		`"${story.title}" [${story.sourceName ?? story.sourceUrl}]`;
	return `${line(merge.keep)} <- ${merge.archive.map(line).join(", ")}`;
}

function countReasons(list: readonly FlaggedEntry[]): Record<string, number> {
	const out: Record<string, number> = {};
	for (const { reasons } of list) {
		const key = reasons.join("+");
		out[key] = (out[key] ?? 0) + 1;
	}
	return out;
}

export async function loadEntries(): Promise<PlanEntry[]> {
	const rows = await Entry.find({})
		.select(
			"kind name slug status tagline description homepageUrl repoUrl docsUrl source viewCount createdAt dedupeKeys duplicateOf"
		)
		.lean<Record<string, unknown>[]>();
	const counts = await Entry.aggregate<{ _id: unknown; count: number }>([
		{
			$match: {
				kind: "component",
				status: "published",
				parentLibraryId: { $exists: true },
			},
		},
		{ $group: { _id: "$parentLibraryId", count: { $sum: 1 } } },
	]);
	const componentsOf = new Map(
		counts.map((row) => [idOf(row._id), row.count] as const)
	);
	return rows.map((row) => {
		const id = idOf(row._id);
		return {
			...(row as unknown as PlanEntry),
			_id: id,
			duplicateOf: row.duplicateOf ? idOf(row.duplicateOf) : undefined,
			componentCount: componentsOf.get(id) ?? 0,
		};
	});
}

async function loadStories(): Promise<PlanStory[]> {
	const rows = await News.find({ status: "published" })
		.select(
			"title summary sourceUrl sourceName postedAt status source viewCount duplicateOf"
		)
		.lean<Record<string, unknown>[]>();
	return rows.map((row) => ({
		...(row as unknown as PlanStory),
		_id: idOf(row._id),
		duplicateOf: row.duplicateOf ? idOf(row.duplicateOf) : undefined,
	}));
}

export async function applyEntryMerge(merge: EntryMerge): Promise<number> {
	let archived = 0;
	for (const repeat of merge.archive) {
		const result = await Entry.updateOne(
			{ _id: repeat._id, duplicateOf: { $exists: false } },
			{
				$set: { status: "archived", duplicateOf: merge.keep._id },
				$unset: { dedupeKeys: 1 },
			}
		);
		if (result.modifiedCount === 0) {
			continue;
		}
		archived += 1;
		await Entry.updateOne(
			{ _id: merge.keep._id },
			{ $inc: { viewCount: repeat.viewCount ?? 0 } }
		);
		await News.updateMany(
			{ relatedEntries: repeat._id },
			{ $addToSet: { relatedEntries: merge.keep._id } }
		);
		await News.updateMany(
			{ relatedEntries: repeat._id },
			{ $pull: { relatedEntries: repeat._id } }
		);
	}
	return archived;
}

async function applyStoryMerge(merge: StoryMerge): Promise<number> {
	const keepUrl = canonicalizeUrl(merge.keep.sourceUrl) ?? merge.keep.sourceUrl;
	let archived = 0;
	for (const repeat of merge.archive) {
		const result = await News.updateOne(
			{ _id: repeat._id, status: "published" },
			{ $set: { status: "archived", duplicateOf: merge.keep._id } }
		);
		if (result.modifiedCount === 0) {
			continue;
		}
		archived += 1;
		await News.updateOne(
			{ _id: merge.keep._id },
			{ $inc: { viewCount: repeat.viewCount ?? 0 } }
		);
		const url = canonicalizeUrl(repeat.sourceUrl) ?? repeat.sourceUrl;
		if (url === keepUrl) {
			continue;
		}
		await News.updateOne(
			{ _id: merge.keep._id, "extraSources.url": { $ne: repeat.sourceUrl } },
			{
				$push: {
					extraSources: {
						url: repeat.sourceUrl,
						name: repeat.sourceName ?? "",
						postedAt: repeat.postedAt,
					},
				},
			}
		);
	}
	return archived;
}

async function setKeys(keys: Map<string, string[]>) {
	let set = 0;
	let conflicts = 0;
	for (const [id, dedupeKeys] of keys) {
		try {
			await Entry.updateOne({ _id: id }, { $set: { dedupeKeys } });
			set += 1;
		} catch (error) {
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
			conflicts += 1;
		}
	}
	return { set, conflicts };
}

export async function runDedupeCleanup(
	options: CleanupOptions = {}
): Promise<CleanupReport> {
	const apply = options.apply === true;
	const entries = await loadEntries();
	const plan = planEntryCleanup(entries);
	const stories = await loadStories();
	const storyMerges = planNewsCleanup(stories);

	let duplicatesArchived = 0;
	let junkArchived = 0;
	let keys = { set: 0, conflicts: 0 };
	let storiesArchived = 0;
	if (apply) {
		for (const merge of plan.merges) {
			duplicatesArchived += await applyEntryMerge(merge);
		}
		for (const { entry, reasons } of plan.junk) {
			const result = await Entry.updateOne(
				{ _id: entry._id, status: "published" },
				{ $set: { status: "archived", safetyFlags: reasons } }
			);
			junkArchived += result.modifiedCount;
		}
		keys = await setKeys(plan.keys);
		for (const merge of storyMerges) {
			storiesArchived += await applyStoryMerge(merge);
		}
	} else {
		duplicatesArchived = plan.merges.reduce(
			(sum, merge) => sum + merge.archive.length,
			0
		);
		junkArchived = plan.junk.length;
		keys = { set: plan.keys.size, conflicts: 0 };
		storiesArchived = storyMerges.reduce(
			(sum, merge) => sum + merge.archive.length,
			0
		);
	}

	return {
		applied: apply,
		entries: {
			scanned: entries.length,
			duplicateGroups: plan.merges.length,
			duplicatesArchived,
			heldGroups: plan.held.length,
			junkArchived,
			junkByReason: countReasons(plan.junk),
			review: plan.review.length,
			reviewByReason: countReasons(plan.review),
			keysSet: keys.set,
			keyConflicts: keys.conflicts,
		},
		news: {
			scanned: stories.length,
			duplicateGroups: storyMerges.length,
			duplicatesArchived: storiesArchived,
		},
		samples: {
			duplicates: plan.merges.slice(0, SAMPLE_LIMIT).map(mergeLabel),
			held: plan.held.slice(0, SAMPLE_LIMIT).map(mergeLabel),
			junk: plan.junk.slice(0, SAMPLE_LIMIT).map(flaggedLabel),
			review: plan.review.slice(0, SAMPLE_LIMIT).map(flaggedLabel),
			stories: storyMerges.slice(0, SAMPLE_LIMIT).map(storyLabel),
		},
	};
}
