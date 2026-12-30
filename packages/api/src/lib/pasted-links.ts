/**
 * The links of an admin text paste. Each one is a RawSource row of kind
 * "manual" whose `ref` is the job that works on it. A link whose job is
 * over without finishing it moves to the new job; a link of a live job, a
 * finished one and the rows of other imports stay as they are.
 */
import type { JobLife } from "@updatenight/scraper";

export interface PastedLinkCounts {
	/** Imported before. */
	doneCount: number;
	newCount: number;
	/** Left unfinished by an earlier paste, now with the new job. */
	retryCount: number;
	/** Another job works on it, or another import has it waiting. */
	waitingCount: number;
}

interface PastedRow {
	_id: unknown;
	kind?: string;
	processed?: boolean;
	ref?: string | null;
	url?: string;
}

/** The ids of the jobs of `rows` that still run. */
async function liveJobIds(rows: PastedRow[]): Promise<Set<string>> {
	const { ScrapeJob } = await import("@updatenight/db");
	const { isJobAlive } = await import("@updatenight/scraper");
	const ids = [...new Set(rows.map((row) => row.ref ?? ""))].filter((id) =>
		ScrapeJob.base.isValidObjectId(id)
	);
	if (ids.length === 0) {
		return new Set();
	}
	const jobs = (await ScrapeJob.find({ _id: { $in: ids } })
		.select("status aliveAt createdAt")
		.lean()) as unknown as (JobLife & { _id: unknown })[];
	const now = new Date();
	return new Set(
		jobs.filter((job) => isJobAlive(job, now)).map((job) => String(job._id))
	);
}

/** Gives the links that need work to job `jobId` and counts what became of each. */
export async function queuePastedLinks(
	urls: string[],
	jobId: string
): Promise<PastedLinkCounts> {
	const { RawSource } = await import("@updatenight/db");
	const counts: PastedLinkCounts = {
		doneCount: 0,
		newCount: 0,
		retryCount: 0,
		waitingCount: 0,
	};
	const rows = (await RawSource.find({ url: { $in: urls } })
		.select("kind processed ref url")
		.lean()) as unknown as PastedRow[];
	const unfinished = new Map(
		rows
			.filter((row) => row.kind === "manual" && !row.processed)
			.map((row) => [row.url, row] as const)
	);
	const done = new Set(
		rows.filter((row) => row.processed).map((row) => row.url)
	);
	const known = new Set(rows.map((row) => row.url));
	const live = await liveJobIds([...unfinished.values()]);

	// Only from the job it was read with, so of two pastes in the same instant
	// one gets the link.
	const moveToJob = async (row: PastedRow): Promise<boolean> => {
		if (row.ref && live.has(row.ref)) {
			return false;
		}
		const moved = await RawSource.updateOne(
			{
				_id: String(row._id),
				processed: { $ne: true },
				ref: row.ref ?? null,
			},
			{ $set: { ref: jobId } }
		);
		return moved.modifiedCount > 0;
	};

	for (const url of urls) {
		const row = unfinished.get(url);
		if (row) {
			counts[(await moveToJob(row)) ? "retryCount" : "waitingCount"]++;
		} else if (known.has(url)) {
			counts[done.has(url) ? "doneCount" : "waitingCount"]++;
		} else {
			const existing = await RawSource.findOneAndUpdate(
				{ kind: "manual", url },
				{
					$setOnInsert: {
						kind: "manual",
						ref: jobId,
						url,
						rawText: "",
						processed: false,
					},
				},
				{ upsert: true, new: false }
			);
			counts[existing ? "waitingCount" : "newCount"]++;
		}
	}
	return counts;
}
