/**
 * The compile step of an automatic run: lists the outlets that repeated a
 * story under it, then has the AI write articles of our own for stories
 * with several sources. Off unless AUTO_SCRAPE_COMPILE=true.
 */
import type { PipelineDeps } from "../bulk/deps.ts";
import { type CompileResult, compileArticles } from "../compile/compile.ts";
import { joinRepeats } from "../compile/repeat-sources.ts";
import type { AutoSettings } from "./config.ts";
import type { FeedStory } from "./feeds.ts";
import { runSweepStep } from "./sweep-step.ts";

export interface CompileStepResult extends CompileResult {
	/** Repeats of another outlet now listed under their story. */
	linked: number;
}

/** Saves its result on the job when it did anything. Never fails the run. */
export function compileStep(
	pipeline: PipelineDeps,
	settings: Pick<AutoSettings, "compilePerDay">,
	repeats: readonly FeedStory[],
	write: (fields: Record<string, unknown>) => Promise<void>
): Promise<CompileStepResult | undefined> {
	const perDay = settings.compilePerDay ?? 0;
	if (perDay === 0) {
		return Promise.resolve(undefined);
	}
	return runSweepStep(
		"compiled",
		async () => {
			const linked = await joinRepeats(pipeline, repeats);
			return { linked, ...(await compileArticles(pipeline, perDay)) };
		},
		write,
		pipeline.log,
		(result) =>
			result.linked + result.asked + result.skipped + result.failed > 0
	);
}
