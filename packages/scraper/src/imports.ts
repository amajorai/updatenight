import type { PipelineDeps } from "./bulk/deps.ts";
import { loadPipelineDeps } from "./bulk/deps.ts";
import {
	type IngestResult,
	ingestMessages,
	loadDiscordMessages,
	loadGithubStarMessages,
	loadTelegramMessages,
} from "./bulk/ingest.ts";
import { runPipelineForJob } from "./bulk/pipeline.ts";
import type { ShareKind } from "./bulk/shares.ts";
import { errorMessage } from "./error-text.ts";
import { withSignOfLife } from "./job-life.ts";

/**
 * Marks the parent job running, runs `work`, and records the terminal
 * status with targeted updates (the stages save progress on the same job).
 * Any throw is captured onto the job: these run fire-and-forget.
 */
async function runImport(
	jobId: string,
	// biome-ignore lint/suspicious/noExplicitAny: mongoose document
	work: (job: any) => Promise<void>
): Promise<void> {
	const { ScrapeJob } = await import("@updatenight/db");
	const job = await ScrapeJob.findById(jobId);
	if (!job) {
		return;
	}
	job.status = "running";
	job.aliveAt = new Date();
	await job.save();
	try {
		await withSignOfLife(ScrapeJob, jobId, () => work(job));
		await ScrapeJob.updateOne(
			{ _id: jobId },
			{ $set: { status: "done", completedAt: new Date() } }
		);
	} catch (err) {
		await ScrapeJob.updateOne(
			{ _id: jobId },
			{
				$set: { status: "failed", completedAt: new Date() },
				$push: { errors: errorMessage(err) },
			}
		);
	}
}

/** Ingests the full history of one source (free, idempotent). */
async function ingestKind(
	deps: PipelineDeps,
	kind: ShareKind
): Promise<IngestResult> {
	if (kind === "github") {
		const stars = await loadGithubStarMessages(deps.log);
		return await ingestMessages(deps, stars.messages, {
			skippedArchived: stars.archived,
		});
	}
	const messages =
		kind === "discord"
			? await loadDiscordMessages(deps.log)
			: await loadTelegramMessages({});
	return await ingestMessages(deps, messages);
}

/**
 * Admin import for Discord, Telegram or the GitHub stars: ingest the full
 * history, then take up to `count` items through triage, extract and news.
 */
function runChatImport(
	kind: ShareKind,
	jobId: string,
	count: number
): Promise<void> {
	return runImport(jobId, async () => {
		const deps = await loadPipelineDeps();
		await deps.connect();
		await ingestKind(deps, kind);
		await runPipelineForJob(jobId, { kinds: [kind], limit: count }, deps);
	});
}

/** Stores the curator's GitHub stars (GITHUB_USERNAME) as bulk rows. No AI. */
export async function ingestGithubStars(): Promise<IngestResult> {
	const deps = await loadPipelineDeps();
	await deps.connect();
	return await ingestKind(deps, "github");
}

export function runDiscordImport(jobId: string, count: number): Promise<void> {
	return runChatImport("discord", jobId, count);
}

export function runTelegramImport(jobId: string, count: number): Promise<void> {
	return runChatImport("telegram", jobId, count);
}

export function runGithubImport(jobId: string, count: number): Promise<void> {
	return runChatImport("github", jobId, count);
}
