/**
 * `bun run bulk auto`: one automatic scrape run from the command line, the
 * same run the server scheduler starts. Prints what each step did.
 */
import type { PipelineDeps } from "../bulk/deps.ts";
import { loadAutoRunDeps, runAutoScrape } from "./run.ts";

function show(value: unknown): string {
	if (Array.isArray(value)) {
		return value.length ? value.join("; ") : "none";
	}
	if (typeof value === "number" && !Number.isInteger(value)) {
		return value.toFixed(1);
	}
	return typeof value === "object" && value !== null
		? JSON.stringify(value)
		: String(value);
}

function print(label: string, values: Record<string, unknown>): void {
	const parts = Object.entries(values).map(
		([key, value]) => `${key} ${show(value)}`
	);
	console.log(`${label}: ${parts.join(", ")}`);
}

/** Runs once; answers the exit code: 0 done, 1 failed. */
export async function runAutoScrapeCommand(
	pipeline: PipelineDeps
): Promise<number> {
	const deps = { ...(await loadAutoRunDeps()), pipeline };
	const jobId = await runAutoScrape("cli", deps);
	const job = await pipeline.models.ScrapeJob.findById(jobId).lean();
	const stats = (job?.stats ?? {}) as Record<string, Record<string, unknown>>;
	const ai = (stats.ai ?? {}) as Record<string, Record<string, unknown>>;
	const steps: [string, Record<string, unknown> | undefined][] = [
		["feeds", stats.feeds],
		["trending", stats.trending],
		["ingest", stats.ingest],
		["triage", ai.triage],
		["extract", ai.extract],
		["news", ai.news],
		["articles", stats.compiled],
	];
	for (const [label, values] of steps) {
		if (values) {
			print(label, values);
		}
	}
	print("auto", {
		job: jobId,
		status: job?.status,
		written: job?.extractedCount ?? 0,
		...(job?.errors?.length ? { errors: job.errors.join(" | ") } : {}),
	});
	return job?.status === "done" ? 0 : 1;
}
