import { adminMiddleware } from "@/middleware/auth";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { ScrapeView } from "@updatenight/ui/components/admin/scrape/scrape-view";
import type { ScrapeApi } from "@updatenight/ui/lib/admin/scrape";

// Server functions stay in this route file (the admin middleware check in
// src/middleware/auth.security.test.ts reads them here); the page UI is the
// shared scrape view in packages/ui.

// ─── Server functions ────────────────────────────────────────────────────────

export const fetchScrapeStatus = createServerFn({ method: "GET" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo, Entry, News, RawSource, ScrapeJob } =
		await import("@updatenight/db");
	await connectMongo();

	const [rawSourceStats, entryStats, newsStats, recentJobs] =
		await Promise.all([
			RawSource.aggregate([
				{
					$group: {
						_id: { kind: "$kind", processed: "$processed" },
						count: { $sum: 1 },
					},
				},
			]),
			Entry.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			News.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			(ScrapeJob.find({}).sort({ createdAt: -1 }).limit(8).lean() as Promise<any[]>),
		]);

	const byKind: Record<string, { processed: number; unprocessed: number }> = {};
	for (const row of rawSourceStats) {
		const kind = row._id.kind as string;
		if (!byKind[kind]) byKind[kind] = { processed: 0, unprocessed: 0 };
		if (row._id.processed) byKind[kind].processed += row.count;
		else byKind[kind].unprocessed += row.count;
	}

	return {
		rawSources: byKind,
		entries: Object.fromEntries(
			entryStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		) as Record<string, number>,
		news: Object.fromEntries(
			newsStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		) as Record<string, number>,
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		recentJobs: recentJobs.map((j: any) => ({
			id: j._id.toString(),
			sourceKind: j.sourceKind,
			status: j.status,
			inputSize: j.inputSize,
			extractedCount: j.extractedCount,
			errors: j.errors ?? [],
			createdAt: j.createdAt?.toISOString(),
		})),
	};
});

export const importGithubStars = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { count: number }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource, ScrapeJob, Entry } = await import("@updatenight/db");
		const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
		await connectMongo();

		const fetchSize = Math.max(data.count * 3, 100);
		const stars = await discoverGitHubStars(fetchSize);

		let imported = 0;
		let skipped = 0;
		const errors: string[] = [];
		let lastEntry: { name: string; homepageUrl: string } | null = null;
		let lastUrl = "";

		for (const star of stars) {
			if (imported >= data.count) break;
			const alreadyProcessed = await RawSource.findOne({ kind: "github", url: star.url, processed: true }).lean();
			if (alreadyProcessed) { skipped++; continue; }
			const alreadyEntry = await Entry.findOne({ $or: [{ repoUrl: star.url }, { homepageUrl: star.url }] }).lean();
			if (alreadyEntry) { skipped++; continue; }

			const job = await ScrapeJob.create({ status: "queued", sourceKind: "github", inputSize: 1, extractedCount: 0, errors: [] });
			const jobId = job._id.toString();
			await RawSource.findOneAndUpdate(
				{ kind: "github", url: star.url },
				{ $set: { ref: jobId, processed: false }, $setOnInsert: { kind: "github", url: star.url, rawText: star.rawText } },
				{ upsert: true }
			);
			await runJob(jobId);
			const updatedJob = await ScrapeJob.findById(jobId).lean() as { errors?: string[] } | null;
			if (updatedJob?.errors?.length) errors.push(...updatedJob.errors);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
			const entry = await Entry.findOne({ $or: [{ repoUrl: star.url }, { homepageUrl: star.url }] }).lean() as any;
			if (entry) lastEntry = { name: entry.name, homepageUrl: entry.homepageUrl };
			lastUrl = star.url;
			imported++;
		}

		return { imported, skipped, errors, lastUrl, lastEntry };
	});

export const triggerGithubScrape = createServerFn({ method: "POST" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo, RawSource, ScrapeJob } = await import("@updatenight/db");
	const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
	await connectMongo();

	const candidates = await discoverGitHubStars();
	const job = await ScrapeJob.create({ status: "queued", sourceKind: "github", inputSize: candidates.length, extractedCount: 0, errors: [] });
	const jobId = job._id.toString();

	let created = 0;
	for (const c of candidates) {
		const r = await RawSource.findOneAndUpdate(
			{ kind: "github", url: c.url },
			{ $setOnInsert: { kind: "github", ref: jobId, url: c.url, rawText: c.rawText, processed: false } },
			{ upsert: true, includeResultMetadata: true }
		);
		if (r?.lastErrorObject?.updatedExisting === false) {
			created++;
		} else {
			await RawSource.updateOne({ kind: "github", url: c.url, processed: false }, { $set: { ref: jobId } });
		}
	}

	job.inputSize = candidates.length;
	await job.save();

	// biome-ignore lint/suspicious/noEmptyBlockStatements: fire-and-forget
	runJob(jobId).catch((_e) => {});

	return { jobId, total: candidates.length, newUrls: created };
});

export const importDiscord = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { count: number }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Entry } = await import("@updatenight/db");
		const { ingestAllDiscordChannels, runOneJob } = await import("@updatenight/scraper");
		await connectMongo();
		await ingestAllDiscordChannels();

		let imported = 0;
		const errors: string[] = [];
		let lastEntry: { name: string; homepageUrl: string } | null = null;
		let lastUrl = "";

		for (let i = 0; i < data.count; i++) {
			const result = await runOneJob("discord");
			if (!result.url) break;
			if (result.errors.length) errors.push(...result.errors);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const entry = await Entry.findOne({ homepageUrl: result.url }).lean() as any;
			if (entry) lastEntry = { name: entry.name as string, homepageUrl: entry.homepageUrl as string };
			lastUrl = result.url;
			imported++;
		}

		return { imported, skipped: 0, errors, lastUrl, lastEntry };
	});

export const importTelegram = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { count: number }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Entry } = await import("@updatenight/db");
		const { ingestTelegramPosts, runOneJob } = await import("@updatenight/scraper");
		await connectMongo();
		await ingestTelegramPosts(7);

		let imported = 0;
		const errors: string[] = [];
		let lastEntry: { name: string; homepageUrl: string } | null = null;
		let lastUrl = "";

		for (let i = 0; i < data.count; i++) {
			const result = await runOneJob("telegram");
			if (!result.url) break;
			if (result.errors.length) errors.push(...result.errors);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const entry = await Entry.findOne({ homepageUrl: result.url }).lean() as any;
			if (entry) lastEntry = { name: entry.name as string, homepageUrl: entry.homepageUrl as string };
			lastUrl = result.url;
			imported++;
		}

		return { imported, skipped: 0, errors, lastUrl, lastEntry };
	});

export const triggerDiscordScrape = createServerFn({ method: "POST" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo } = await import("@updatenight/db");
	const { ingestAllDiscordChannels, claimAndRun } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestAllDiscordChannels();
	const jobId = await claimAndRun("discord");
	return { jobId };
});

export const triggerTelegramScrape = createServerFn({ method: "POST" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo } = await import("@updatenight/db");
	const { ingestTelegramPosts, claimAndRun } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestTelegramPosts(7);
	const jobId = await claimAndRun("telegram");
	return { jobId };
});


export const fetchImageBackfillStats = createServerFn({ method: "GET" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();
	const [total, missingOg, missingShot] = await Promise.all([
		Entry.countDocuments({ status: { $ne: "archived" } }),
		Entry.countDocuments({
			status: { $ne: "archived" },
			$or: [{ ogImage: { $exists: false } }, { ogImage: null }, { ogImage: "" }],
		}),
		Entry.countDocuments({
			status: { $ne: "archived" },
			"screenshots.0": { $exists: false },
		}),
	]);
	return { total, missingOg, missingShot };
});

export const runImageBackfill = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { limit: number }) => data)
	.handler(async ({ data }) => {
		const { connectMongo } = await import("@updatenight/db");
		const { backfillImages } = await import("@updatenight/scraper");
		await connectMongo();
		return backfillImages(data.limit);
	});

export const purgeRawSources = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { kind: string; processed: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource } = await import("@updatenight/db");
		await connectMongo();
		const filter: Record<string, unknown> = {};
		if (data.kind !== "all") filter.kind = data.kind;
		if (data.processed !== "all") filter.processed = data.processed === "true";
		const result = await RawSource.deleteMany(filter);
		return { ok: true, deleted: result.deletedCount };
	});


export const submitTextPaste = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { text: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();

		const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
		const urls = [...new Set(data.text.match(urlRegex) ?? [])];

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "text-paste",
			inputSize: urls.length,
			extractedCount: 0,
			errors: [],
		});

		let added = 0;
		for (const url of urls) {
			const result = await RawSource.findOneAndUpdate(
				{ kind: "text-paste", url },
				{ $setOnInsert: { kind: "text-paste", ref: job._id.toString(), url, processed: false } },
				{ upsert: true, includeResultMetadata: true },
			);
			if (result?.lastErrorObject?.updatedExisting === false) added++;
		}

		const jobId = job._id.toString();
		import("@updatenight/scraper")
			.then(({ runJob }) => runJob(jobId))
			// biome-ignore lint/suspicious/noEmptyBlockStatements: fire-and-forget
			.catch((_e) => {});

		return { jobId, urlCount: urls.length, newCount: added };
	});

export const getTextPasteJobStatus = createServerFn({ method: "GET" }).middleware([adminMiddleware])
	.inputValidator((data: { jobId: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const job = await ScrapeJob.findById(data.jobId).lean() as any;
		if (!job) return null;
		return {
			status: job.status as "queued" | "running" | "done" | "failed",
			extractedCount: job.extractedCount as number,
			errors: job.errors as string[],
		};
	});

export const fetchAutoScrapeStatus = createServerFn({ method: "GET" })
	.middleware([adminMiddleware])
	.handler(async () => {
		const { connectMongo, ScrapeJob, TrendingCandidate } = await import(
			"@updatenight/db"
		);
		const { autoScrapeStatus } = await import("@updatenight/scraper");
		await connectMongo();
		return await autoScrapeStatus({ ScrapeJob, TrendingCandidate });
	});

export const runAutoScrapeNow = createServerFn({ method: "POST" })
	.middleware([adminMiddleware])
	.handler(async () => {
		const { startAutoScrape } = await import("@updatenight/scraper");
		const { jobId } = await startAutoScrape("admin");
		return { jobId };
	});

// ─── Route ───────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/admin/scrape")({
	component: AdminScrape,
});

// Imports here run before the server function answers; "Scrape all" for
// Discord and Telegram reads the relay's last seven days.
const scrapeApi: ScrapeApi = {
	autoScrape: {
		status: () => fetchAutoScrapeStatus(),
		run: () => runAutoScrapeNow(),
	},
	backfillImages: (limit) => runImageBackfill({ data: { limit } }),
	backfillStats: () => fetchImageBackfillStats(),
	fetchStatus: () => fetchScrapeStatus(),
	jobStatus: (jobId) => getTextPasteJobStatus({ data: { jobId } }),
	purge: (kind, processed) => purgeRawSources({ data: { kind, processed } }),
	statusOnOpen: true,
	sources: {
		github: {
			import: (count) => importGithubStars({ data: { count } }),
			trigger: () => triggerGithubScrape(),
		},
		discord: {
			description:
				"Pulls URLs from configured channels. Imports as entries for later processing.",
			import: (count) => importDiscord({ data: { count } }),
			trigger: () => triggerDiscordScrape(),
		},
		telegram: {
			description:
				"Fetches last 7 days from the relay. Imports as entries for later processing.",
			import: (count) => importTelegram({ data: { count } }),
			trigger: () => triggerTelegramScrape(),
		},
	},
	submitText: (text) => submitTextPaste({ data: { text } }),
};

function AdminScrape() {
	return <ScrapeView api={scrapeApi} />;
}
