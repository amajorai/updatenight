/**
 * The maker step of an automatic run: gives the tools that have no maker
 * yet (the AI named none, or the lookup failed) their publisher profile.
 * New tools of the run get theirs when they are written; this step catches
 * the rest.
 */
import type { PipelineDeps } from "../bulk/deps.ts";
import {
	linkEntryMakers,
	type MakerBackfillResult,
} from "../makers/backfill.ts";
import { runSweepStep } from "./sweep-step.ts";

/**
 * Runs the sweep and saves its result on the job when it linked a tool or
 * made a news outlet a tool maker. Never fails the run.
 */
export function linkMakersStep(
	pipeline: Pick<PipelineDeps, "log" | "makers" | "models">,
	write: (fields: Record<string, unknown>) => Promise<void>
): Promise<MakerBackfillResult | undefined> {
	const { makers } = pipeline;
	if (!makers) {
		return Promise.resolve(undefined);
	}
	return runSweepStep(
		"makers",
		() =>
			linkEntryMakers({
				Entry: pipeline.models.Entry,
				log: pipeline.log,
				makers,
			}),
		write,
		pipeline.log,
		// A run that only took news marks off still changed the makers list.
		(result) => result.linked + result.unmarked > 0
	);
}
