/**
 * Writes of the picture backfills. Each one keeps the values before and after
 * in its own record, and is made only while the entry still holds the values
 * the job read: what somebody edited during the run, or since, stays.
 */
import type { Model } from "../bulk/deps.ts";

/** Covers of entries, or previews of components. */
export type PictureJob = "cover" | "preview";

export interface PictureValues {
	componentPreview?: { background?: string; type?: string; url?: string };
	coverSource?: string;
	ogImage?: string;
	screenshots?: string[];
}

export interface PictureModels {
	Entry: Model;
	EntryPictureChange: Model;
}

const FIELDS: Record<PictureJob, readonly (keyof PictureValues)[]> = {
	cover: ["coverSource", "ogImage", "screenshots"],
	preview: ["componentPreview"],
};

export const DEFAULT_UNDO = 500;

/** The filter for an entry that still holds these values; null means none. */
function holds(job: PictureJob, values: PictureValues) {
	if (job === "preview") {
		return values.componentPreview
			? { "componentPreview.url": values.componentPreview.url ?? null }
			: { componentPreview: null };
	}
	return {
		coverSource: values.coverSource ?? null,
		ogImage: values.ogImage ?? null,
		screenshots: values.screenshots ?? null,
	};
}

function pick(job: PictureJob, values: PictureValues): PictureValues {
	return Object.fromEntries(
		FIELDS[job]
			.filter((field) => values[field] !== undefined)
			.map((field) => [field, values[field]])
	) as PictureValues;
}

export interface PictureWrite {
	after: PictureValues;
	/** The entry as the job read it. */
	entry: PictureValues & { _id: unknown };
	job: PictureJob;
	/** Fields that say the job looked at the entry. */
	looked: Record<string, Date>;
	/** What else must be as the job read it, such as the addresses it used. */
	unchanged: Record<string, unknown>;
}

/** Stores new pictures; false when the entry was edited since it was read. */
export async function writePictures(
	{ Entry, EntryPictureChange }: PictureModels,
	{ after, entry, job, looked, unchanged }: PictureWrite
): Promise<boolean> {
	const before = pick(job, entry);
	// The record comes first: a run that stops between the two writes leaves a
	// record too many, which the undo passes by, never a change without one.
	const change = await EntryPictureChange.create({
		after,
		before,
		entryId: entry._id,
		job,
		state: "written",
	});
	const { matchedCount } = await Entry.updateOne(
		{
			_id: entry._id,
			status: "published",
			...unchanged,
			...holds(job, before),
		},
		{ $set: { ...after, ...looked } },
		{ timestamps: false }
	);
	if (matchedCount === 0) {
		await EntryPictureChange.updateOne(
			{ _id: change._id },
			{ $set: { state: "left" } }
		);
	}
	return matchedCount > 0;
}

export interface UndoResult {
	/** Entries somebody edited since: left as they are. */
	kept: number;
	/** Entries that show their old picture again. */
	restored: number;
	/** Changes the run took, or would take in a dry run. */
	taken: number;
	/** Changes that could be taken back when the run began. */
	written: number;
}

interface ChangeRow {
	_id: unknown;
	after: PictureValues;
	before: PictureValues;
	entryId: unknown;
}

/** Takes back the changes of a job, the newest first. */
export async function undoPictures(
	{ Entry, EntryPictureChange }: PictureModels,
	job: PictureJob,
	options: { dryRun?: boolean; limit?: number } = {}
): Promise<UndoResult> {
	const query = { job, state: "written" };
	const written: number = await EntryPictureChange.countDocuments(query);
	const limit = options.limit ?? DEFAULT_UNDO;
	const result: UndoResult = {
		kept: 0,
		restored: 0,
		taken: Math.min(written, limit),
		written,
	};
	if (options.dryRun || written === 0) {
		return result;
	}
	const changes: ChangeRow[] = await EntryPictureChange.find(query)
		.sort({ _id: -1 })
		.limit(limit)
		.lean();
	for (const { _id, after, before, entryId } of changes) {
		const missing = FIELDS[job].filter((field) => before[field] === undefined);
		const { matchedCount } = await Entry.updateOne(
			{ _id: entryId, ...holds(job, after) },
			{
				...(missing.length < FIELDS[job].length ? { $set: before } : {}),
				...(missing.length > 0
					? { $unset: Object.fromEntries(missing.map((field) => [field, ""])) }
					: {}),
			},
			{ timestamps: false }
		);
		const state = matchedCount > 0 ? "undone" : "kept";
		await EntryPictureChange.updateOne({ _id }, { $set: { state } });
		result[state === "undone" ? "restored" : "kept"]++;
	}
	return result;
}
