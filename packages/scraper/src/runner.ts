import type { ScrapeSourceKind } from "@updatenight/types";

const BATCH_SIZE = 3;

export async function enqueue(
	sourceKind: ScrapeSourceKind,
	payload: unknown
): Promise<string> {
	const { ScrapeJob, RawSource } = await import("@updatenight/db");
	const job = await ScrapeJob.create({
		status: "queued",
		sourceKind,
		inputSize: Array.isArray(payload) ? payload.length : 1,
		extractedCount: 0,
		errors: [],
	});
	await RawSource.create({
		kind: sourceKind,
		ref: job._id.toString(),
		rawPayload: payload,
		processed: false,
	});
	return job._id.toString();
}

/**
 * Creates a job, claims all unprocessed RawSources of `sourceKind`, and runs them.
 * Used by Discord and Telegram scrapers after ingestion deposits RawSources.
 */
export async function claimAndRun(
	sourceKind: ScrapeSourceKind
): Promise<string> {
	const { ScrapeJob, RawSource } = await import("@updatenight/db");

	const job = await ScrapeJob.create({
		status: "queued",
		sourceKind,
		inputSize: 0,
		extractedCount: 0,
		errors: [],
	});
	const jobId = job._id.toString();

	const updateResult = await RawSource.updateMany(
		{ kind: sourceKind, processed: false },
		{ $set: { ref: jobId } }
	);

	job.inputSize = updateResult.modifiedCount;
	await job.save();

	// biome-ignore lint/suspicious/noEmptyBlockStatements: intentional fire-and-forget
	runJob(jobId).catch((_err) => {});
	return jobId;
}

async function processSource(
	// biome-ignore lint/suspicious/noExplicitAny: mongoose document
	source: any,
	jobId: string
): Promise<{ extracted: number; error?: string }> {
	if (!source.url) {
		return { extracted: 0 };
	}

	const { Entry, Candidate, News } = await import("@updatenight/db");
	const { classifyAndExtractUrl } = await import("@updatenight/ai");

	// Skip URLs already promoted to Entry
	const existing = await Entry.findOne({ homepageUrl: source.url }).lean();
	if (existing) {
		source.processed = true;
		await source.save();
		return { extracted: 0 };
	}

	try {
		const result = await classifyAndExtractUrl(
			source.url,
			source.kind,
			source.rawText ?? undefined
		);

		if (result.contentType === "news") {
			const { data } = result;
			await News.findOneAndUpdate(
				{ sourceUrl: data.sourceUrl ?? source.url },
				{
					$setOnInsert: {
						title: data.title,
						summary: data.summary,
						sourceUrl: data.sourceUrl ?? source.url,
						sourceName: data.sourceName,
						postedAt: source.sourceDate ?? new Date(),
						ingestedAt: new Date(),
						topics: data.topics ?? [],
						status: "draft",
						source: { kind: source.kind, ref: source.ref },
						_aiUsage: result.usage ?? null,
					},
				},
				{ upsert: true }
			);
		} else {
			const { data: draft } = result;
			await Candidate.findOneAndUpdate(
				{
					homepageUrl: draft.homepageUrl,
					status: { $in: ["pending", "approved"] },
				},
				{
					$setOnInsert: {
						jobId,
						name: draft.name,
						tagline: draft.tagline,
						homepageUrl: draft.homepageUrl,
						kind: draft.kind,
						confidence: draft.confidence ?? 0.5,
						rawData: { ...draft, _aiUsage: result.usage ?? null },
						status: "pending",
						sourceDate: source.sourceDate,
					},
				},
				{ upsert: true, includeResultMetadata: true }
			);
		}

		source.processed = true;
		await source.save();
		return { extracted: 1 };
	} catch (err) {
		return {
			extracted: 0,
			error: err instanceof Error ? err.message : String(err),
		};
	}
}

export async function runJob(jobId: string): Promise<void> {
	const { ScrapeJob, RawSource } = await import("@updatenight/db");
	const job = await ScrapeJob.findById(jobId);
	if (!job) {
		throw new Error(`Job not found: ${jobId}`);
	}

	job.status = "running";
	await job.save();

	try {
		const sources = await RawSource.find({ ref: jobId, processed: false });
		let extracted = 0;

		for (let i = 0; i < sources.length; i += BATCH_SIZE) {
			const batch = sources.slice(i, i + BATCH_SIZE);
			const results = await Promise.allSettled(
				batch.map((source) => processSource(source, jobId))
			);
			for (const r of results) {
				if (r.status === "fulfilled") {
					extracted += r.value.extracted;
					if (r.value.error) {
						job.errors = [...job.errors, r.value.error];
					}
				} else {
					const msg =
						r.reason instanceof Error ? r.reason.message : String(r.reason);
					job.errors = [...job.errors, msg];
				}
			}
			await job.save();
		}

		job.extractedCount = extracted;
		job.status = "done";
		job.completedAt = new Date();
		await job.save();
	} catch (err) {
		job.status = "failed";
		job.errors = [
			...job.errors,
			err instanceof Error ? err.message : String(err),
		];
		await job.save();
	}
}
