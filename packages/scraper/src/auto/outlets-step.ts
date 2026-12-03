/**
 * The outlet step of an automatic run: gives the stories that have no
 * outlet yet (written by the admin form, or while a lookup failed) their
 * publisher profile. New stories of the run get theirs when they are
 * written; this step catches the rest.
 */
import type { PipelineDeps } from "../bulk/deps.ts";
import { errorMessage } from "../error-text.ts";
import {
	linkNewsOutlets,
	type OutletBackfillResult,
} from "../outlets/backfill.ts";

/**
 * Runs the sweep and saves its result on the job when it linked anything.
 * Never fails the run: the outlet of a story is extra, and the next run
 * tries again.
 */
export async function linkOutletsStep(
	pipeline: Pick<PipelineDeps, "log" | "models" | "outlets">,
	write: (fields: Record<string, unknown>) => Promise<void>
): Promise<OutletBackfillResult | undefined> {
	const { outlets } = pipeline;
	if (!outlets) {
		return;
	}
	try {
		const result = await linkNewsOutlets({
			log: pipeline.log,
			News: pipeline.models.News,
			outlets,
		});
		if (result.linked === 0) {
			return;
		}
		await write({ "stats.outlets": result });
		return result;
	} catch (error) {
		pipeline.log(`auto scrape: outlets failed: ${errorMessage(error)}`);
		return;
	}
}
