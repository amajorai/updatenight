/**
 * The outlet step of an automatic run: gives the stories that have no
 * outlet yet (written by the admin form, or while a lookup failed) their
 * publisher profile. New stories of the run get theirs when they are
 * written; this step catches the rest.
 */
import type { PipelineDeps } from "../bulk/deps.ts";
import {
	linkNewsOutlets,
	type OutletBackfillResult,
} from "../outlets/backfill.ts";
import { runSweepStep } from "./sweep-step.ts";

/**
 * Runs the sweep and saves its result on the job when it linked anything.
 * Never fails the run.
 */
export function linkOutletsStep(
	pipeline: Pick<PipelineDeps, "log" | "models" | "outlets">,
	write: (fields: Record<string, unknown>) => Promise<void>
): Promise<OutletBackfillResult | undefined> {
	const { outlets } = pipeline;
	if (!outlets) {
		return Promise.resolve(undefined);
	}
	return runSweepStep(
		"outlets",
		() =>
			linkNewsOutlets({
				log: pipeline.log,
				News: pipeline.models.News,
				outlets,
			}),
		write,
		pipeline.log
	);
}
