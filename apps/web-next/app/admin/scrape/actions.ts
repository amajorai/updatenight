"use server";

export interface TriggerResult {
	jobId: string;
	newUrls?: number;
	total?: number;
}

export interface BatchImportResult {
	errors: string[];
	imported: number;
	lastEntry?: { name: string; homepageUrl: string } | null;
	lastUrl?: string;
	skipped: number;
}

export async function fetchScrapeStatus() {
	const { connectMongo, Entry, News, RawSource, ScrapeJob } = await import(
		"@updatenight/db"
	);
	await connectMongo();

	const [rawSourceStats, entryStats, newsStats, recentJobs] = await Promise.all(
		[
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
			ScrapeJob.find({}).sort({ createdAt: -1 }).limit(8).lean(),
		]
	);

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

	return {
		rawSources: byKind,
		entries: Object.fromEntries(
			entryStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		) as Record<string, number>,
		news: Object.fromEntries(
			newsStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		) as Record<string, number>,
		recentJobs: (
			recentJobs as unknown as {
				_id: unknown;
				sourceKind: unknown;
				status: unknown;
				inputSize: unknown;
				extractedCount: unknown;
				errors?: unknown[];
				createdAt?: { toISOString: () => string };
			}[]
		).map((j) => ({
			id: String(j._id),
			sourceKind: j.sourceKind as string,
			status: j.status as string,
			inputSize: j.inputSize as number,
			extractedCount: j.extractedCount as number,
			errors: (j.errors ?? []) as string[],
			createdAt: j.createdAt?.toISOString(),
		})),
	};
}

export async function importGithubStars(
	count: number
): Promise<BatchImportResult> {
	const { connectMongo, RawSource, ScrapeJob, Entry } = await import(
		"@updatenight/db"
	);
	const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
	await connectMongo();

	const fetchSize = Math.max(count * 3, 100);
	const stars = await discoverGitHubStars(fetchSize);

	let imported = 0;
	let skipped = 0;
	const errors: string[] = [];
	let lastEntry: { name: string; homepageUrl: string } | null = null;
	let lastUrl = "";

	for (const star of stars) {
		if (imported >= count) {
			break;
		}
		const alreadyProcessed = await RawSource.findOne({
			kind: "github",
			url: star.url,
			processed: true,
		}).lean();
		if (alreadyProcessed) {
			skipped++;
			continue;
		}
		const alreadyEntry = await Entry.findOne({
			$or: [{ repoUrl: star.url }, { homepageUrl: star.url }],
		}).lean();
		if (alreadyEntry) {
			skipped++;
			continue;
		}

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "github",
			inputSize: 1,
			extractedCount: 0,
			errors: [],
		});
		const jobId = job._id.toString();
		await RawSource.findOneAndUpdate(
			{ kind: "github", url: star.url },
			{
				$set: { ref: jobId, processed: false },
				$setOnInsert: { kind: "github", url: star.url, rawText: star.rawText },
			},
			{ upsert: true }
		);
		await runJob(jobId);
		const updatedJob = (await ScrapeJob.findById(jobId).lean()) as {
			errors?: string[];
		} | null;
		if (updatedJob?.errors?.length) {
			errors.push(...updatedJob.errors);
		}
		const entry = (await Entry.findOne({
			$or: [{ repoUrl: star.url }, { homepageUrl: star.url }],
		}).lean()) as { name?: unknown; homepageUrl?: unknown } | null;
		if (entry) {
			lastEntry = {
				name: entry.name as string,
				homepageUrl: entry.homepageUrl as string,
			};
		}
		lastUrl = star.url;
		imported++;
	}

	return { imported, skipped, errors, lastUrl, lastEntry };
}

export async function triggerGithubScrape(): Promise<TriggerResult> {
	const { connectMongo, RawSource, ScrapeJob } = await import(
		"@updatenight/db"
	);
	const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
	await connectMongo();

	const candidates = await discoverGitHubStars();
	const job = await ScrapeJob.create({
		status: "queued",
		sourceKind: "github",
		inputSize: candidates.length,
		extractedCount: 0,
		errors: [],
	});
	const jobId = job._id.toString();

	let created = 0;
	for (const c of candidates) {
		const r = await RawSource.findOneAndUpdate(
			{ kind: "github", url: c.url },
			{
				$setOnInsert: {
					kind: "github",
					ref: jobId,
					url: c.url,
					rawText: c.rawText,
					processed: false,
				},
			},
			{ upsert: true, includeResultMetadata: true }
		);
		if (r?.lastErrorObject?.updatedExisting === false) {
			created++;
		} else {
			await RawSource.updateOne(
				{ kind: "github", url: c.url, processed: false },
				{ $set: { ref: jobId } }
			);
		}
	}

	job.inputSize = candidates.length;
	await job.save();

	// biome-ignore lint/suspicious/noEmptyBlockStatements: fire-and-forget
	runJob(jobId).catch((_e) => {});

	return { jobId, total: candidates.length, newUrls: created };
}

export async function importDiscord(count: number): Promise<BatchImportResult> {
	const { connectMongo, Entry } = await import("@updatenight/db");
	const { ingestAllDiscordChannels, runOneJob } = await import(
		"@updatenight/scraper"
	);
	await connectMongo();
	await ingestAllDiscordChannels();

	let imported = 0;
	const errors: string[] = [];
	let lastEntry: { name: string; homepageUrl: string } | null = null;
	let lastUrl = "";

	for (let i = 0; i < count; i++) {
		const result = await runOneJob("discord");
		if (!result.url) {
			break;
		}
		if (result.errors.length) {
			errors.push(...result.errors);
		}
		const entry = (await Entry.findOne({
			homepageUrl: result.url,
		}).lean()) as { name?: unknown; homepageUrl?: unknown } | null;
		if (entry) {
			lastEntry = {
				name: entry.name as string,
				homepageUrl: entry.homepageUrl as string,
			};
		}
		lastUrl = result.url;
		imported++;
	}

	return { imported, skipped: 0, errors, lastUrl, lastEntry };
}

export async function importTelegram(
	count: number
): Promise<BatchImportResult> {
	const { connectMongo, Entry } = await import("@updatenight/db");
	const { ingestTelegramPosts, runOneJob } = await import(
		"@updatenight/scraper"
	);
	await connectMongo();
	await ingestTelegramPosts(7);

	let imported = 0;
	const errors: string[] = [];
	let lastEntry: { name: string; homepageUrl: string } | null = null;
	let lastUrl = "";

	for (let i = 0; i < count; i++) {
		const result = await runOneJob("telegram");
		if (!result.url) {
			break;
		}
		if (result.errors.length) {
			errors.push(...result.errors);
		}
		const entry = (await Entry.findOne({
			homepageUrl: result.url,
		}).lean()) as { name?: unknown; homepageUrl?: unknown } | null;
		if (entry) {
			lastEntry = {
				name: entry.name as string,
				homepageUrl: entry.homepageUrl as string,
			};
		}
		lastUrl = result.url;
		imported++;
	}

	return { imported, skipped: 0, errors, lastUrl, lastEntry };
}

export async function triggerDiscordScrape(): Promise<TriggerResult> {
	const { connectMongo } = await import("@updatenight/db");
	const { ingestAllDiscordChannels, claimAndRun } = await import(
		"@updatenight/scraper"
	);
	await connectMongo();
	await ingestAllDiscordChannels();
	const jobId = await claimAndRun("discord");
	return { jobId };
}

export async function triggerTelegramScrape(): Promise<TriggerResult> {
	const { connectMongo } = await import("@updatenight/db");
	const { ingestTelegramPosts, claimAndRun } = await import(
		"@updatenight/scraper"
	);
	await connectMongo();
	await ingestTelegramPosts(7);
	const jobId = await claimAndRun("telegram");
	return { jobId };
}

export async function fetchImageBackfillStats() {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();
	const [total, missingOg, missingShot] = await Promise.all([
		Entry.countDocuments({ status: { $ne: "archived" } }),
		Entry.countDocuments({
			status: { $ne: "archived" },
			$or: [
				{ ogImage: { $exists: false } },
				{ ogImage: null },
				{ ogImage: "" },
			],
		}),
		Entry.countDocuments({
			status: { $ne: "archived" },
			"screenshots.0": { $exists: false },
		}),
	]);
	return { total, missingOg, missingShot };
}

export async function runImageBackfill(
	limit: number
): Promise<{ processed: number; updated: number; errors: number }> {
	const { connectMongo } = await import("@updatenight/db");
	const { backfillImages } = await import("@updatenight/scraper");
	await connectMongo();
	return backfillImages(limit);
}

export async function purgeRawSources(
	kind: string,
	processed: string
): Promise<{ ok: boolean; deleted: number }> {
	const { connectMongo, RawSource } = await import("@updatenight/db");
	await connectMongo();
	const filter: Record<string, unknown> = {};
	if (kind !== "all") {
		filter.kind = kind;
	}
	if (processed !== "all") {
		filter.processed = processed === "true";
	}
	const result = await RawSource.deleteMany(filter);
	return { ok: true, deleted: result.deletedCount };
}

export async function submitTextPaste(
	text: string
): Promise<{ jobId: string; urlCount: number; newCount: number }> {
	const { connectMongo, RawSource, ScrapeJob } = await import(
		"@updatenight/db"
	);
	await connectMongo();

	const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
	const urls = [...new Set(text.match(urlRegex) ?? [])];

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
			{
				$setOnInsert: {
					kind: "text-paste",
					ref: job._id.toString(),
					url,
					processed: false,
				},
			},
			{ upsert: true, includeResultMetadata: true }
		);
		if (result?.lastErrorObject?.updatedExisting === false) {
			added++;
		}
	}

	const jobId = job._id.toString();
	import("@updatenight/scraper")
		.then(({ runJob }) => runJob(jobId))
		// biome-ignore lint/suspicious/noEmptyBlockStatements: fire-and-forget
		.catch((_e) => {});

	return { jobId, urlCount: urls.length, newCount: added };
}

export async function getTextPasteJobStatus(jobId: string): Promise<{
	status: "queued" | "running" | "done" | "failed";
	extractedCount: number;
	errors: string[];
} | null> {
	const { connectMongo, ScrapeJob } = await import("@updatenight/db");
	await connectMongo();
	const job = (await ScrapeJob.findById(jobId).lean()) as {
		status: "queued" | "running" | "done" | "failed";
		extractedCount: number;
		errors: string[];
	} | null;
	if (!job) {
		return null;
	}
	return {
		status: job.status,
		extractedCount: job.extractedCount,
		errors: job.errors,
	};
}
