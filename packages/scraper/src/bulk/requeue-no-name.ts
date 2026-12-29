/**
 * `bun run bulk requeue-no-name`: gives the rows a new start that gave up
 * because the model's answer had no product name (issue #296). The answer is
 * now checked while the model can still correct it, so a new try can work.
 * Without --write it only reports.
 *
 * It takes only rows whose stored error is exactly that one, that gave up on
 * it, and that made no entry or story. A row that is given back has no stored
 * error any more, so a second run does not take it again.
 */
import type { Model } from "./deps.ts";
import { NO_PRODUCT_NAME } from "./extract-entry.ts";
import { classifyFailure, gaveUpFields } from "./failure-causes.ts";
import { BULK_FILTER } from "./job.ts";

export const DEFAULT_REQUEUE_LIMIT = 50;
const NO_NAME_ERROR = `extract: ${NO_PRODUCT_NAME}`;

export interface RequeueResult {
	/** Every row that gave up this way. */
	gaveUp: number;
	/** Rows given back to the extract stage. */
	requeued: number;
}

/** The rows that gave up only because the answer had no name. */
export function noNameFilter(): Record<string, unknown> {
	const reason = classifyFailure(NO_NAME_ERROR).skipReason ?? "";
	return {
		...BULK_FILTER,
		lastError: NO_NAME_ERROR,
		entryId: { $exists: false },
		newsId: { $exists: false },
		// Skipped with that reason, or failed before rows were skipped for it.
		$and: [
			{
				$or: [
					{
						"triage.type": "skip",
						"triage.skipReason": gaveUpFields(reason)["triage.skipReason"],
					},
					{ "triage.type": "catalog", failed: true },
				],
			},
		],
	};
}

export async function runRequeueNoName(
	RawSource: Model,
	options: { limit?: number; write?: boolean },
	log: (line: string) => void
): Promise<RequeueResult> {
	const filter = noNameFilter();
	const label = options.write ? "requeue-no-name" : "requeue-no-name (dry run)";
	const gaveUp: number = await RawSource.countDocuments(filter);
	// The newest first: a trending repo is worth most while it is new.
	const rows: Array<{ _id: unknown; kind?: string; url?: string }> =
		await RawSource.find(filter)
			.select({ kind: 1, url: 1 })
			.sort({ sourceDate: -1, _id: -1 })
			.limit(options.limit ?? DEFAULT_REQUEUE_LIMIT)
			.lean();
	const result: RequeueResult = { gaveUp, requeued: 0 };
	for (const row of rows) {
		log(`${label}: ${row.kind} ${row.url}`);
		if (!options.write) {
			continue;
		}
		const written = await RawSource.updateOne(
			{ ...filter, _id: row._id },
			{
				$set: {
					attempts: 0,
					failed: false,
					processed: false,
					"triage.type": "catalog",
				},
				$unset: { lastError: "", "triage.skipReason": "" },
			}
		);
		result.requeued += written.matchedCount;
	}
	log(
		`${label}: ${gaveUp} rows gave up without a name, ${rows.length} taken, ${result.requeued} given back`
	);
	return result;
}
