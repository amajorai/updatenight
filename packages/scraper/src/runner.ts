import type { ScrapeSourceKind } from "@updatenight/types";

const BATCH_SIZE = 3;
const WWW_RE = /^www\./;
const HOMEPAGE_RE = /^Homepage:\s*(.+)$/m;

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

function hostnameFromUrl(url: string): string {
	try {
		return new URL(url).hostname.replace(WWW_RE, "");
	} catch {
		return url;
	}
}

function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

function urlHash(url: string): string {
	let h = 5381;
	for (let i = 0; i < url.length; i++) {
		h = (h * 33 + url.charCodeAt(i)) % 2_147_483_647;
	}
	return h.toString(36).slice(0, 6);
}

function buildEntryFields(source: {
	url: string;
	kind: string;
	rawText?: string;
}): {
	name: string;
	tagline: string;
	homepageUrl: string;
	repoUrl?: string;
	kind: "tool" | "skill" | "mcp";
} {
	const { url, rawText = "" } = source;

	if (source.kind === "github" && rawText) {
		const firstLine = rawText.split("\n")[0] ?? "";
		const colonIdx = firstLine.indexOf(": ");
		const fullName = colonIdx >= 0 ? firstLine.slice(0, colonIdx) : firstLine;
		const description =
			colonIdx >= 0 ? firstLine.slice(colonIdx + 2).trim() : "";
		const projectName = fullName.includes("/")
			? (fullName.split("/")[1] ?? fullName)
			: fullName;
		const homepageMatch = HOMEPAGE_RE.exec(rawText);
		const homepage = homepageMatch?.[1]?.trim();

		return {
			name: projectName || hostnameFromUrl(url),
			tagline: description,
			homepageUrl: homepage || url,
			repoUrl: url,
			kind: "tool",
		};
	}

	return {
		name: hostnameFromUrl(url),
		tagline: "",
		homepageUrl: url,
		kind: "tool",
	};
}

async function processSource(
	// biome-ignore lint/suspicious/noExplicitAny: mongoose document
	source: any,
	_jobId: string
): Promise<{ extracted: number; error?: string }> {
	if (!source.url) {
		return { extracted: 0 };
	}

	const { Entry } = await import("@updatenight/db");

	const fields = buildEntryFields(source);

	const existing = await Entry.findOne({
		$or: [
			{ homepageUrl: fields.homepageUrl },
			...(fields.repoUrl ? [{ repoUrl: fields.repoUrl }] : []),
		],
	}).lean();

	if (existing) {
		source.processed = true;
		await source.save();
		return { extracted: 0 };
	}

	try {
		const baseSlug =
			slugify(fields.name) ||
			slugify(hostnameFromUrl(fields.homepageUrl)) ||
			"entry";

		const entryData = {
			kind: fields.kind,
			name: fields.name,
			tagline: fields.tagline,
			description: "",
			homepageUrl: fields.homepageUrl,
			repoUrl: fields.repoUrl,
			categories: [],
			tags: [],
			pricing: "unknown" as const,
			status: "published" as const,
			aiProcessed: false,
			source: { kind: source.kind, ref: source.ref },
			publishedAt: new Date(),
		};

		try {
			await Entry.create({ ...entryData, slug: baseSlug });
		} catch (err: unknown) {
			if ((err as { code?: number })?.code === 11_000) {
				await Entry.create({
					...entryData,
					slug: `${baseSlug}-${urlHash(fields.homepageUrl)}`,
				});
			} else {
				throw err;
			}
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
