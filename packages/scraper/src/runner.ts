import type { ScrapeSourceKind } from "@updatenight/types";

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

export async function runJob(jobId: string): Promise<void> {
	const { ScrapeJob, RawSource, Candidate } = await import("@updatenight/db");
	const job = await ScrapeJob.findById(jobId);
	if (!job) {
		throw new Error(`Job not found: ${jobId}`);
	}

	job.status = "running";
	await job.save();

	try {
		const sources = await RawSource.find({ ref: jobId, processed: false });
		let extracted = 0;

		for (const source of sources) {
			try {
				const { extractEntryFromUrl } = await import("@updatenight/ai");
				if (source.url) {
					const draft = await extractEntryFromUrl(source.url);
					const result = await Candidate.findOneAndUpdate(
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
								rawData: draft,
								status: "pending",
							},
						},
						{ upsert: true, includeResultMetadata: true }
					);
					if (result?.lastErrorObject?.updatedExisting === false) {
						extracted++;
					}
				}
				source.processed = true;
				await source.save();
			} catch (err) {
				job.errors.push(err instanceof Error ? err.message : String(err));
			}
		}

		job.extractedCount = extracted;
		job.status = "done";
		job.completedAt = new Date();
		await job.save();
	} catch (err) {
		job.status = "failed";
		job.errors.push(err instanceof Error ? err.message : String(err));
		await job.save();
	}
}
