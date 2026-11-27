import { discoverGitHubStars } from "./adapters/github.ts";
import { loadPipelineDeps } from "./bulk/deps.ts";
import {
	ingestMessages,
	loadDiscordMessages,
	loadTelegramMessages,
} from "./bulk/ingest.ts";
import { runPipelineForJob } from "./bulk/pipeline.ts";
import type { ShareKind } from "./bulk/shares.ts";
import { runJob } from "./runner.ts";

function message(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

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
	await job.save();
	try {
		await work(job);
		await ScrapeJob.updateOne(
			{ _id: jobId },
			{ $set: { status: "done", completedAt: new Date() } }
		);
	} catch (err) {
		await ScrapeJob.updateOne(
			{ _id: jobId },
			{
				$set: { status: "failed", completedAt: new Date() },
				$push: { errors: message(err) },
			}
		);
	}
}

/**
 * Admin import for Discord or Telegram: ingest the full history (free,
 * idempotent), then take up to `count` items through triage, extract and
 * news.
 */
function runChatImport(
	kind: ShareKind,
	jobId: string,
	count: number
): Promise<void> {
	return runImport(jobId, async () => {
		const deps = await loadPipelineDeps();
		await deps.connect();
		const messages =
			kind === "discord"
				? await loadDiscordMessages(deps.log)
				: await loadTelegramMessages({});
		await ingestMessages(deps, messages);
		await runPipelineForJob(jobId, { kinds: [kind], limit: count }, deps);
	});
}

export function runDiscordImport(jobId: string, count: number): Promise<void> {
	return runChatImport("discord", jobId, count);
}

export function runTelegramImport(jobId: string, count: number): Promise<void> {
	return runChatImport("telegram", jobId, count);
}

export function runGithubImport(jobId: string, count: number): Promise<void> {
	return runImport(jobId, async (job) => {
		const { ScrapeJob, RawSource, Entry } = await import("@updatenight/db");
		const discovered = await discoverGitHubStars(count * 3);
		let imported = 0;

		for (const pick of discovered) {
			if (imported >= count) {
				break;
			}
			const existing = await Entry.findOne({ homepageUrl: pick.url }).lean();
			if (existing) {
				continue;
			}
			try {
				const childJob = await ScrapeJob.create({
					status: "queued",
					sourceKind: "github",
					inputSize: 1,
					extractedCount: 0,
					errors: [],
				});
				await RawSource.findOneAndUpdate(
					{ kind: "github", url: pick.url },
					{
						$setOnInsert: {
							kind: "github",
							ref: childJob._id.toString(),
							url: pick.url,
							rawText: pick.rawText,
							processed: false,
						},
					},
					{ upsert: true }
				);
				await runJob(childJob._id.toString());
				imported++;
				job.extractedCount = imported;
				await job.save();
			} catch (err) {
				job.errors = [...job.errors, message(err)];
				await job.save();
			}
		}
	});
}
