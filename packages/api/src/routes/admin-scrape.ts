// The scraper: its state, its jobs, and the imports an admin starts by hand.
// Mounted in admin.ts, behind its guard: admins only.

import { zValidator } from "@hono/zod-validator";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { linksInText } from "../lib/links-in-text.ts";
import { queuePastedLinks } from "../lib/pasted-links.ts";
import type { AppEnv } from "../types.ts";

const componentLibraryImportSchema = z.object({
	componentsUrl: z.string().url().max(2048),
	homepageUrl: z.string().url().max(2048).optional(),
	name: z.string().trim().min(1).max(120),
	repoUrl: z.string().url().max(2048).optional(),
});

const admin = new Hono<AppEnv>();

/**
 * Reads a whole source and starts its import. When the source cannot be
 * read, the answer has the reason, for the admin who pressed the button.
 */
async function answerStart(
	c: Context<AppEnv>,
	start: () => Promise<Record<string, unknown>>
) {
	try {
		return c.json(await start());
	} catch (error) {
		console.error("[admin] an import did not start:", error);
		return c.json(
			{ error: error instanceof Error ? error.message : String(error) },
			500
		);
	}
}

admin.get("/jobs/:id", async (c) => {
	const { ScrapeJob } = await import("@updatenight/db");
	const id = c.req.param("id");
	if (!ScrapeJob.base.isValidObjectId(id)) {
		return c.json({ error: "Not found" }, 404);
	}
	const job = await ScrapeJob.findById(id).lean();
	if (!job) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json(job);
});

admin.get("/scrape/status", async (c) => {
	const { Entry, News, Candidate, RawSource, ScrapeJob } = await import(
		"@updatenight/db"
	);

	const [rawSourceStats, candidateStats, entryStats, newsStats, recentJobs] =
		await Promise.all([
			RawSource.aggregate([
				{
					$group: {
						_id: { kind: "$kind", processed: "$processed" },
						count: { $sum: 1 },
					},
				},
			]),
			Candidate.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			Entry.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			News.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			ScrapeJob.find({}).sort({ createdAt: -1 }).limit(10).lean(),
		]);

	const byKind: Record<string, { processed: number; unprocessed: number }> = {};
	for (const row of rawSourceStats) {
		const kind = row._id.kind as string;
		if (!byKind[kind]) {
			byKind[kind] = { processed: 0, unprocessed: 0 };
		}
		if (row._id.processed) {
			byKind[kind].processed += row.count;
		} else {
			byKind[kind].unprocessed += row.count;
		}
	}

	// Bulk pipeline counts (ingested, triaged by type, extracted, news,
	// skipped, failed, waiting). A failure here must not hide the rest.
	let pipeline: unknown = null;
	try {
		const { pipelineCounts } = await import("@updatenight/scraper");
		pipeline = await pipelineCounts({ Entry, News, RawSource, ScrapeJob });
	} catch {
		pipeline = null;
	}

	return c.json({
		pipeline,
		rawSources: byKind,
		candidates: Object.fromEntries(
			candidateStats.map((r: { _id: string; count: number }) => [
				r._id,
				r.count,
			])
		),
		entries: Object.fromEntries(
			entryStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		),
		news: Object.fromEntries(
			newsStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		),
		recentJobs,
	});
});

admin.post("/scrape/github-test", async (c) => {
	try {
		const { discoverGitHubStars } = await import("@updatenight/scraper");
		const { connectMongo, RawSource, ScrapeJob, Candidate } = await import(
			"@updatenight/db"
		);
		await connectMongo();

		const candidates = await discoverGitHubStars(1);
		if (candidates.length === 0) {
			return c.json({ error: "No GitHub stars found" }, 404);
		}
		const pick = candidates[0];

		const job = await ScrapeJob.create({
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
					ref: job._id.toString(),
					url: pick.url,
					rawText: pick.rawText,
					processed: false,
				},
			},
			{ upsert: true }
		);

		const { runJob } = await import("@updatenight/scraper");
		await runJob(job._id.toString());

		const updatedJob = await ScrapeJob.findById(job._id).lean();
		const candidate = await Candidate.findOne({ jobId: job._id }).lean();

		return c.json({ jobId: job._id, job: updatedJob, candidate });
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

admin.post(
	"/scrape/component-library",
	zValidator("json", componentLibraryImportSchema),
	async (c) => {
		const input = c.req.valid("json");
		const { assertPublicHttpsUrl } = await import("@updatenight/scraper");
		try {
			await assertPublicHttpsUrl(input.componentsUrl);
			if (input.homepageUrl) {
				await assertPublicHttpsUrl(input.homepageUrl);
			}
			if (input.repoUrl) {
				await assertPublicHttpsUrl(input.repoUrl);
			}
		} catch (error) {
			return c.json(
				{
					error:
						error instanceof Error
							? error.message
							: "Component library URLs must be public HTTPS URLs",
				},
				400
			);
		}

		const { connectMongo, RawSource, ScrapeJob } = await import(
			"@updatenight/db"
		);
		await connectMongo();
		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "component-library",
			inputSize: 1,
			extractedCount: 0,
			errors: [],
		});
		const source = await RawSource.findOneAndUpdate(
			{ kind: "component-library", url: input.componentsUrl },
			{
				$set: {
					ref: job._id.toString(),
					rawPayload: {
						name: input.name,
						homepageUrl: input.homepageUrl,
						repoUrl: input.repoUrl,
					},
					processed: false,
				},
				$setOnInsert: {
					kind: "component-library",
					url: input.componentsUrl,
				},
			},
			{ upsert: true, new: true }
		);
		if (!source) {
			throw new Error("Unable to queue component library source");
		}

		const jobId = job._id.toString();
		const sourceId = source._id.toString();
		import("@updatenight/scraper")
			.then(({ runComponentLibraryImport }) =>
				runComponentLibraryImport(jobId, sourceId)
			)
			.catch(async (error: unknown) => {
				const failedJob = await ScrapeJob.findById(jobId);
				if (!failedJob) {
					return;
				}
				failedJob.status = "failed";
				failedJob.completedAt = new Date();
				failedJob.errors = [
					...failedJob.errors,
					error instanceof Error ? error.message : String(error),
				];
				await failedJob.save();
			});

		return c.json({ jobId });
	}
);

admin.post(
	"/scrape/github-import",
	zValidator("json", z.object({ count: z.number().int().positive() })),
	async (c) => {
		const { count } = c.req.valid("json");
		const { claimImportJob, runGithubImport } = await import(
			"@updatenight/scraper"
		);
		const { connectMongo, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();

		// While an import of this kind runs, the answer is that job.
		const { jobId, started } = await claimImportJob(ScrapeJob, "github", count);
		if (started) {
			runGithubImport(jobId, count).catch(() => {
				/* fire-and-forget — errors are recorded on the job */
			});
		}

		return c.json({ jobId });
	}
);

admin.post("/scrape/github-trigger", async (c) => {
	const { ingestGithubStars, claimAndRun } = await import(
		"@updatenight/scraper"
	);
	return await answerStart(c, async () => {
		const result = await ingestGithubStars();
		const jobId = await claimAndRun("github");
		return { jobId, total: result.messages, newUrls: result.inserted };
	});
});

admin.post(
	"/scrape/discord-import",
	zValidator("json", z.object({ count: z.number().int().positive() })),
	async (c) => {
		const { count } = c.req.valid("json");
		const { claimImportJob, runDiscordImport } = await import(
			"@updatenight/scraper"
		);
		const { connectMongo, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();

		// While an import of this kind runs, the answer is that job.
		const { jobId, started } = await claimImportJob(
			ScrapeJob,
			"discord",
			count
		);
		if (started) {
			runDiscordImport(jobId, count).catch(() => {
				/* fire-and-forget — errors are recorded on the job */
			});
		}

		return c.json({ jobId });
	}
);

admin.post("/scrape/discord-trigger", async (c) => {
	const { ingestAllDiscordChannels, claimAndRun } = await import(
		"@updatenight/scraper"
	);
	return await answerStart(c, async () => {
		await ingestAllDiscordChannels();
		return { jobId: await claimAndRun("discord") };
	});
});

admin.post(
	"/scrape/telegram-import",
	zValidator("json", z.object({ count: z.number().int().positive() })),
	async (c) => {
		const { count } = c.req.valid("json");
		const { claimImportJob, runTelegramImport } = await import(
			"@updatenight/scraper"
		);
		const { connectMongo, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();

		// While an import of this kind runs, the answer is that job.
		const { jobId, started } = await claimImportJob(
			ScrapeJob,
			"telegram",
			count
		);
		if (started) {
			runTelegramImport(jobId, count).catch(() => {
				/* fire-and-forget — errors are recorded on the job */
			});
		}

		return c.json({ jobId });
	}
);

admin.post("/scrape/telegram-trigger", async (c) => {
	const { ingestTelegramPosts, claimAndRun } = await import(
		"@updatenight/scraper"
	);
	return await answerStart(c, async () => {
		// Everything the relay holds (90 days); ingest is idempotent.
		await ingestTelegramPosts();
		return { jobId: await claimAndRun("telegram") };
	});
});

admin.post(
	"/scrape/text-paste",
	zValidator("json", z.object({ text: z.string().min(1) })),
	async (c) => {
		const { text } = c.req.valid("json");
		const { connectMongo, ScrapeJob } = await import("@updatenight/db");
		const { runJob } = await import("@updatenight/scraper");
		await connectMongo();

		const urls = linksInText(text);

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "manual",
			inputSize: urls.length,
			extractedCount: 0,
			errors: [],
			aliveAt: new Date(),
		});
		const counts = await queuePastedLinks(urls, job._id.toString());

		runJob(job._id.toString()).catch(() => {
			/* fire-and-forget */
		});

		return c.json({ jobId: job._id, urlCount: urls.length, ...counts });
	}
);

admin.get("/scrape/image-backfill/stats", async (c) => {
	const { Entry } = await import("@updatenight/db");
	const [total, missingOg, missingShot] = await Promise.all([
		Entry.countDocuments({}),
		Entry.countDocuments({ ogImage: { $in: [null, ""] } }),
		Entry.countDocuments({ "screenshots.0": { $exists: false } }),
	]);
	return c.json({ total, missingOg, missingShot });
});

admin.post(
	"/scrape/image-backfill",
	zValidator(
		"json",
		z.object({ limit: z.number().int().positive().default(20) })
	),
	async (c) => {
		const { limit } = c.req.valid("json");
		const { backfillImages } = await import("@updatenight/scraper");
		const result = await backfillImages(limit);
		return c.json(result);
	}
);

admin.post(
	"/scrape/raw-sources/purge",
	zValidator(
		"json",
		z.object({
			kind: z.string().default("all"),
			processed: z.string().default("all"),
		})
	),
	async (c) => {
		const { connectMongo, RawSource } = await import("@updatenight/db");
		await connectMongo();
		const { kind, processed } = c.req.valid("json");
		const filter: Record<string, unknown> = {};
		if (kind !== "all") {
			filter.kind = kind;
		}
		if (processed !== "all") {
			filter.processed = processed === "true";
		}
		const result = await RawSource.deleteMany(filter);
		return c.json({ ok: true, deleted: result.deletedCount });
	}
);

export { admin as adminScrape };
