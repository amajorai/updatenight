import type { ScrapeSourceKind } from "@updatenight/types";
import { ingestAllDiscordChannels } from "./adapters/discord.ts";
import { discoverGitHubStars } from "./adapters/github.ts";
import { ingestTelegramPosts } from "./adapters/telegram.ts";
import { runJob, runOneJob } from "./runner.ts";

const TELEGRAM_LOOKBACK_DAYS = 7;

/**
 * Drains up to `count` new entries from already-ingested RawSources of `kind`,
 * recording progress on the parent job as it goes. Shared by Discord + Telegram.
 * `runOneJob` throws once no unprocessed sources remain, which ends the drain.
 */
async function drainQueue(
	// biome-ignore lint/suspicious/noExplicitAny: mongoose document
	job: any,
	kind: ScrapeSourceKind,
	count: number
): Promise<void> {
	let imported = 0;
	for (let i = 0; i < count; i++) {
		try {
			const result = await runOneJob(kind);
			if (result.errors.length) {
				job.errors = [...job.errors, ...result.errors];
			}
			imported++;
			job.extractedCount = imported;
			await job.save();
		} catch (err) {
			job.errors = [
				...job.errors,
				err instanceof Error ? err.message : String(err),
			];
			await job.save();
			break;
		}
	}
}

/**
 * Loads the parent job, runs `work`, and records terminal status. Any throw is
 * captured onto the job rather than surfaced — these run fire-and-forget.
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
		job.status = "done";
		job.completedAt = new Date();
		await job.save();
	} catch (err) {
		job.errors = [
			...job.errors,
			err instanceof Error ? err.message : String(err),
		];
		job.status = "failed";
		await job.save();
	}
}

export function runDiscordImport(jobId: string, count: number): Promise<void> {
	return runImport(jobId, async (job) => {
		await ingestAllDiscordChannels();
		await drainQueue(job, "discord", count);
	});
}

export function runTelegramImport(jobId: string, count: number): Promise<void> {
	return runImport(jobId, async (job) => {
		await ingestTelegramPosts(TELEGRAM_LOOKBACK_DAYS);
		await drainQueue(job, "telegram", count);
	});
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
				job.errors = [
					...job.errors,
					err instanceof Error ? err.message : String(err),
				];
				await job.save();
			}
		}
	});
}
