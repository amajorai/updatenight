import type { ScrapeSourceKind } from "@updatenight/types";

const BATCH_SIZE = 3;
const WWW_RE = /^www\./;
const HOMEPAGE_RE = /^Homepage:\s*(.+)$/m;
const TOPICS_RE = /^Topics:\s*(.+)$/m;
const GITHUB_REPO_RE = /^https?:\/\/github\.com\/([^/]+)\/([^/?#]+)/;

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
	tags: string[];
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
		const topicsMatch = TOPICS_RE.exec(rawText);
		const tags = topicsMatch?.[1]
			? topicsMatch[1]
					.split(",")
					.map((topic) => topic.trim())
					.filter(Boolean)
			: [];

		return {
			name: projectName || hostnameFromUrl(url),
			tagline: description,
			homepageUrl: homepage || url,
			repoUrl: url,
			kind: "tool",
			tags,
		};
	}

	return {
		name: hostnameFromUrl(url),
		tagline: "",
		homepageUrl: url,
		kind: "tool",
		tags: [],
	};
}

async function fetchAndCaptureImages(
	url: string,
	capturePageImages: (
		url: string,
		html: string
	) => Promise<{ ogImage?: string; screenshots: string[] }>,
	githubOg: string | undefined
): Promise<{ ogImage?: string; screenshots: string[] }> {
	const html = await fetch(url, {
		signal: AbortSignal.timeout(12_000),
		headers: {
			"User-Agent":
				"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
			Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
			"Accept-Language": "en-US,en;q=0.9",
		},
	})
		.then((r) => r.text())
		.catch(() => "");
	const images = await capturePageImages(url, html).catch(
		(): { ogImage?: string; screenshots: string[] } => ({ screenshots: [] })
	);
	let screenshots: string[];
	if (images.screenshots.length) {
		screenshots = images.screenshots;
	} else if (githubOg) {
		screenshots = [githubOg];
	} else {
		screenshots = [];
	}
	return { ogImage: images.ogImage ?? githubOg, screenshots };
}

async function captureAndSaveImages(
	// biome-ignore lint/suspicious/noExplicitAny: mongoose model
	Entry: any,
	fields: ReturnType<typeof buildEntryFields>,
	// biome-ignore lint/suspicious/noExplicitAny: scrape source
	source: any
): Promise<void> {
	const { capturePageImages } = await import("@updatenight/ai");
	const isGithubSource = source.kind === "github";
	const isGithubHomepage = GITHUB_REPO_RE.test(fields.homepageUrl);

	// Build GitHub OG URL if a repoUrl is available
	const ghRepoUrl =
		fields.repoUrl ?? (isGithubHomepage ? fields.homepageUrl : undefined);
	const ghMatch = ghRepoUrl ? GITHUB_REPO_RE.exec(ghRepoUrl) : null;
	const githubOg = ghMatch
		? `https://opengraph.githubassets.com/1/${ghMatch[1]}/${ghMatch[2]}`
		: undefined;

	let ogImage: string | undefined;
	let screenshots: string[] = [];

	if (isGithubSource && isGithubHomepage) {
		// GitHub repo with no external homepage → use social preview directly
		ogImage = githubOg;
		screenshots = githubOg ? [githubOg] : [];
	} else {
		const images = await fetchAndCaptureImages(
			fields.homepageUrl,
			capturePageImages,
			githubOg
		);
		ogImage = images.ogImage;
		screenshots = images.screenshots;
	}

	if (ogImage || screenshots.length) {
		await Entry.findOneAndUpdate(
			{
				$or: [
					{ homepageUrl: fields.homepageUrl },
					...(fields.repoUrl ? [{ repoUrl: fields.repoUrl }] : []),
				],
			},
			{
				$set: {
					...(ogImage ? { ogImage } : {}),
					...(screenshots.length ? { screenshots } : {}),
				},
			}
		);
	}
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
			tags: fields.tags,
			pricing: "unknown" as const,
			status: "draft" as const,
			aiProcessed: false,
			source: { kind: source.kind, ref: source.ref },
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

		try {
			await captureAndSaveImages(Entry, fields, source);
		} catch {
			// image capture is non-fatal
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

export interface RunOneResult {
	errors: string[];
	jobId: string;
	status: string;
	url: string;
}

/**
 * Picks one unprocessed RawSource of `kind`, creates a job, and runs it synchronously.
 * Retries up to `maxTries` times, skipping sources that produce no extraction and no errors
 * (e.g. entries that already exist via dedup).
 */
export async function runOneJob(
	kind: ScrapeSourceKind,
	maxTries = 10
): Promise<RunOneResult> {
	const { ScrapeJob, RawSource } = await import("@updatenight/db");
	const skipped: string[] = [];

	for (let i = 0; i < maxTries; i++) {
		const query =
			skipped.length > 0
				? { kind, processed: false, _id: { $nin: skipped } }
				: { kind, processed: false };
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
		const source = (await RawSource.findOne(query).lean()) as any;

		if (!source) {
			throw new Error(`No more unprocessed ${kind} sources (tried ${i})`);
		}

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: kind,
			inputSize: 1,
			extractedCount: 0,
			errors: [],
		});
		const jobId = job._id.toString();

		await RawSource.updateOne({ _id: source._id }, { $set: { ref: jobId } });
		await runJob(jobId);

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
		const updatedJob = (await ScrapeJob.findById(jobId).lean()) as any;
		const hasErrors = (updatedJob?.errors?.length ?? 0) > 0;
		const extracted = (updatedJob?.extractedCount ?? 0) > 0;

		if (extracted || hasErrors) {
			return {
				jobId,
				status: updatedJob?.status ?? "unknown",
				errors: updatedJob?.errors ?? [],
				url: source.url ?? "",
			};
		}

		skipped.push(String(source._id));
	}

	throw new Error(`Could not import from first ${maxTries} ${kind} sources`);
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

type CaptureFn = (
	url: string,
	html: string
) => Promise<{ ogImage?: string; screenshots: string[] }>;

async function resolveBackfillImages(
	homepageUrl: string,
	sourceKind: string,
	existingOg: string | undefined,
	existingShots: string[],
	githubOg: string | undefined,
	captureFn: CaptureFn
): Promise<{ ogImage?: string; screenshots: string[] }> {
	let ogImage = existingOg;
	let screenshots: string[] = [...existingShots];

	if (sourceKind === "github" && GITHUB_REPO_RE.test(homepageUrl)) {
		ogImage ??= githubOg;
		if (!screenshots.length && githubOg) {
			screenshots = [githubOg];
		}
		return { ogImage, screenshots };
	}

	if (ogImage && screenshots.length) {
		return { ogImage, screenshots };
	}

	const images = await fetchAndCaptureImages(homepageUrl, captureFn, githubOg);
	ogImage ??= images.ogImage;
	if (!screenshots.length) {
		screenshots = images.screenshots;
	}
	return { ogImage, screenshots };
}

async function processBackfillEntry(
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean document
	entry: any,
	// biome-ignore lint/suspicious/noExplicitAny: mongoose model
	Entry: any,
	captureFn: CaptureFn
): Promise<boolean> {
	const homepageUrl = entry.homepageUrl as string;
	const repoUrl = entry.repoUrl as string | undefined;
	const sourceKind = (entry.source?.kind as string) ?? "text-paste";
	const existingOg = entry.ogImage as string | undefined;
	const existingShots = (entry.screenshots as string[] | undefined) ?? [];

	const ghRepo =
		repoUrl ?? (GITHUB_REPO_RE.test(homepageUrl) ? homepageUrl : undefined);
	const ghMatch = ghRepo ? GITHUB_REPO_RE.exec(ghRepo) : null;
	const githubOg = ghMatch
		? `https://opengraph.githubassets.com/1/${ghMatch[1]}/${ghMatch[2]}`
		: undefined;

	const { ogImage, screenshots } = await resolveBackfillImages(
		homepageUrl,
		sourceKind,
		existingOg,
		existingShots,
		githubOg,
		captureFn
	);

	const oChanged = ogImage && ogImage !== existingOg;
	const sChanged =
		screenshots.length > 0 &&
		(screenshots.length !== existingShots.length ||
			screenshots[0] !== existingShots[0]);

	if (oChanged || sChanged) {
		await Entry.findByIdAndUpdate(entry._id, {
			$set: {
				...(oChanged ? { ogImage } : {}),
				...(sChanged ? { screenshots } : {}),
			},
		});
		return true;
	}
	return false;
}

export async function backfillImages(
	limit = 10
): Promise<{ processed: number; updated: number; errors: number }> {
	const { Entry } = await import("@updatenight/db");
	const { capturePageImages } = await import("@updatenight/ai");

	const entryQuery = Entry.find({
		$or: [
			{ ogImage: { $exists: false } },
			{ ogImage: null },
			{ ogImage: "" },
			{ "screenshots.0": { $exists: false } },
		],
		status: { $ne: "archived" },
	}).limit(limit);
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
	const entries = (await entryQuery.lean()) as any[];

	let updated = 0;
	let errors = 0;

	for (const entry of entries) {
		try {
			const didUpdate = await processBackfillEntry(
				entry,
				Entry,
				capturePageImages
			);
			if (didUpdate) {
				updated++;
			}
		} catch {
			errors++;
		}
	}

	return { processed: entries.length, updated, errors };
}
