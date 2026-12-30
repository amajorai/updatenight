/**
 * The covers stage: gives each catalog entry a real cover. In rule order a
 * screenshot of the project's own website, the site's og:image, a large
 * README image, and the GitHub preview card only as the last resort. Every
 * image is uploaded to R2; a data: URL is never stored.
 *
 *   bun run bulk covers [--limit N] [--concurrency N] [--only-github-cards] [--force] [--dry-run]
 */
import type { CoverSource } from "@updatenight/types/entry";
import {
	assertPublicHttpsUrl,
	fetchPublicHtml,
} from "../component-libraries.ts";
import { sleep } from "../sleep.ts";
import { addStorePictures, publicStoreReader } from "./app-store-pictures.ts";
import type { SourceContent } from "./content.ts";
import { type CoverBrowser, launchCoverBrowser } from "./cover-browser.ts";
import {
	type CoverEntry,
	type CoverOutcome,
	type CoverServices,
	githubRepoUrl,
	resolveCover,
	short,
} from "./covers-resolve.ts";
import { chooseWebsite } from "./covers-rules.ts";
import type { PipelineDeps } from "./deps.ts";
import { fetchPublicImage } from "./guarded-fetch.ts";
import { startStageJob } from "./job.ts";
import { isDeadPicture } from "./picture-check.ts";
import { runTrackedStagePool, type StageResult } from "./stage-run.ts";

export {
	type CoverEntry,
	type CoverFailure,
	type CoverOutcome,
	type CoverRule,
	type CoverServices,
	githubRepoUrl,
	resolveCover,
} from "./covers-resolve.ts";

export const DEFAULT_COVER_CONCURRENCY = 3;
const GITHUB_CARD_PREFIX = "^https://opengraph\\.githubassets\\.com/";

export const R2_MISSING_MESSAGE =
	"R2 is not configured. The covers stage uploads every image to R2 and never stores a data: URL; set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET and R2_PUBLIC_URL.";

export interface CoverServiceOptions {
	fetchContent: (url: string) => Promise<SourceContent>;
	isR2Configured: () => boolean;
	log: (line: string) => void;
	uploadToR2: (
		bytes: Uint8Array,
		key: string,
		contentType: string
	) => Promise<string | null>;
}

const PRIVATE_BLOCK_RE = /private|public hostname|public IP/i;

/**
 * Real cover services: guarded fetches, R2 uploads, and a screenshot
 * browser launched on first use. Throws when R2 is not configured.
 */
export function createCoverServices(
	options: CoverServiceOptions
): CoverServices {
	if (!options.isR2Configured()) {
		throw new Error(R2_MISSING_MESSAGE);
	}
	let browser: Promise<CoverBrowser | null> | null = null;
	return {
		browser: () => {
			browser ??= launchCoverBrowser({
				onBlocked: (url, reason) => {
					if (PRIVATE_BLOCK_RE.test(reason)) {
						options.log(
							`covers: blocked a request to ${url.slice(0, 120)} (${reason})`
						);
					}
				},
			}).catch((error) => {
				options.log(`covers: no screenshot browser (${short(error)})`);
				return null;
			});
			return browser;
		},
		checkUrl: async (url) => {
			try {
				await assertPublicHttpsUrl(url);
				return true;
			} catch {
				return false;
			}
		},
		close: async () => {
			const open = browser ? await browser : null;
			browser = null;
			await open?.close();
		},
		fetchContent: options.fetchContent,
		fetchHtml: fetchPublicHtml,
		fetchImage: (url) => fetchPublicImage(url),
		isDeadPicture,
		now: () => new Date(),
		sleep,
		stores: publicStoreReader,
		upload: async (bytes, key, contentType) => {
			const url = await options.uploadToR2(bytes, key, contentType);
			if (!url) {
				throw new Error(R2_MISSING_MESSAGE);
			}
			return url;
		},
	};
}

export interface CoversOptions {
	concurrency?: number;
	dryRun?: boolean;
	/** Check entries again even when their cover was checked after the last change. */
	force?: boolean;
	/** Only entries of these kinds. */
	kinds?: string[];
	limit?: number;
	/** Only entries whose cover is a GitHub card, missing, a data: URL or pending. */
	onlyGithubCards?: boolean;
}

/** The Entry filter of a covers run. */
export function coversQuery(options: CoversOptions): Record<string, unknown> {
	const clauses: Record<string, unknown>[] = [{ status: { $ne: "archived" } }];
	if (options.kinds?.length) {
		clauses.push({ kind: { $in: options.kinds } });
	}
	if (!options.force) {
		clauses.push({
			$or: [
				{ coverCheckedAt: { $exists: false } },
				{ $expr: { $lt: ["$coverCheckedAt", "$updatedAt"] } },
			],
		});
	}
	if (options.onlyGithubCards) {
		clauses.push({
			$or: [
				{ ogImage: { $regex: GITHUB_CARD_PREFIX } },
				{ ogImage: { $regex: "^data:" } },
				{ coverSource: "pending" },
				{
					$and: [
						{
							$or: [
								{ ogImage: { $exists: false } },
								{ ogImage: "" },
								{ ogImage: null },
							],
						},
						{ "screenshots.0": { $exists: false } },
					],
				},
			],
		});
	}
	return { $and: clauses };
}

const SOURCE_STAT: Record<CoverSource, string> = {
	screenshot: "screenshot",
	og: "og",
	readme: "readme",
	"github-card": "githubCard",
	"app-store": "appStore",
	pending: "pending",
};

function emptyStats(items: number): StageResult {
	return {
		items,
		calls: 0,
		errors: 0,
		seconds: 0,
		screenshot: 0,
		og: 0,
		readme: 0,
		githubCard: 0,
		pending: 0,
		none: 0,
		homepageSet: 0,
		repoSet: 0,
	};
}

/**
 * The update of an entry that got no new cover while some of its pictures are
 * dead: those go, the next good picture is shown, and with none left the
 * entry has the normal look without a picture. It counts as unchecked, so a
 * later covers run tries again.
 */
function dropDead(entry: CoverEntry, dead: readonly string[]) {
	const screenshots = (entry.screenshots ?? []).filter(
		(url) => !dead.includes(url)
	);
	const set: Record<string, unknown> = { screenshots };
	const unset: Record<string, ""> = { coverCheckedAt: "" };
	if (!entry.ogImage || dead.includes(entry.ogImage)) {
		const next = screenshots[0];
		if (next) {
			set.ogImage = next;
			set.coverSource = "pending";
		} else {
			unset.ogImage = "";
			unset.coverSource = "";
		}
	}
	return { set, unset };
}

/** Writes the outcome of one entry; never bumps updatedAt. */
export async function saveCover(
	deps: PipelineDeps,
	entry: CoverEntry,
	outcome: CoverOutcome,
	checkedAt: Date
): Promise<void> {
	// A pending cover still waits for a screenshot, and an entry with no cover
	// at all may have hit a passing fetch error: leave both unchecked so the
	// next covers run picks them up.
	const retry = !outcome.cover || outcome.cover.coverSource === "pending";
	const set: Record<string, unknown> = {
		...(retry ? {} : { coverCheckedAt: checkedAt }),
		...outcome.entryFields,
	};
	const dropped =
		!outcome.cover && outcome.dead?.length
			? dropDead(entry, outcome.dead)
			: null;
	if (outcome.cover) {
		set.ogImage = outcome.cover.ogImage;
		set.screenshots = outcome.cover.screenshots;
		set.coverSource = outcome.cover.coverSource;
	} else if (dropped) {
		Object.assign(set, dropped.set);
	}
	if (Object.keys(set).length === 0) {
		return;
	}
	await deps.models.Entry.updateOne(
		{ _id: entry._id },
		{ $set: set, ...(dropped ? { $unset: dropped.unset } : {}) },
		{ timestamps: false }
	);
}

function describe(entry: CoverEntry, outcome: CoverOutcome): string {
	const source = outcome.cover?.coverSource ?? "none";
	const fails = outcome.failures
		.map((failure) => `${failure.rule} ${failure.reason}`)
		.join("; ");
	return [
		`covers: ${entry.kind}/${entry.slug} ${source} ${outcome.cover?.ogImage ?? "-"}`,
		`was ${entry.ogImage ?? "-"}`,
		`site ${outcome.website?.url ?? "-"}`,
		fails ? `fails ${fails}` : "",
	]
		.filter(Boolean)
		.join(" | ");
}

function countOutcome(stats: StageResult, outcome: CoverOutcome): void {
	const source = outcome.cover?.coverSource;
	const key = source ? SOURCE_STAT[source] : "none";
	stats[key] = (stats[key] ?? 0) + 1;
	if (outcome.entryFields.homepageUrl) {
		stats.homepageSet = (stats.homepageSet ?? 0) + 1;
	}
	if (outcome.entryFields.repoUrl) {
		stats.repoSet = (stats.repoSet ?? 0) + 1;
	}
	for (const failure of outcome.failures) {
		const failKey = `fail_${failure.rule}_${failure.reason}`;
		stats[failKey] = (stats[failKey] ?? 0) + 1;
	}
}

function dryRunLine(entry: CoverEntry): string {
	const website = chooseWebsite({
		homepageUrl: entry.homepageUrl,
		docsUrl: entry.docsUrl,
	});
	const repo = githubRepoUrl(entry.repoUrl) ?? githubRepoUrl(entry.homepageUrl);
	return `covers (dry run): ${entry.kind}/${entry.slug} site ${website?.url ?? "-"} repo ${repo ?? "-"} cover ${entry.ogImage ?? "-"}`;
}

/** The Entry fields a cover is resolved from (CoverEntry). */
export const COVER_FIELDS = {
	kind: 1,
	slug: 1,
	homepageUrl: 1,
	repoUrl: 1,
	docsUrl: 1,
	ogImage: 1,
	screenshots: 1,
	coverSource: 1,
} as const;

/**
 * Stage: covers for entries oldest first. Resumable and idempotent: an
 * entry whose cover was checked after its last change is skipped unless
 * forced, and a failed entry is left unchecked so the next run retries it.
 */
export async function runCovers(
	deps: PipelineDeps,
	options: CoversOptions = {},
	services: CoverServices | undefined = deps.covers
): Promise<StageResult> {
	await deps.connect();
	const started = Date.now();
	let query = deps.models.Entry.find(coversQuery(options))
		.select(COVER_FIELDS)
		.sort({ createdAt: 1, _id: 1 });
	if (options.limit) {
		query = query.limit(options.limit);
	}
	const rows: CoverEntry[] = await query.lean();
	const stats = emptyStats(rows.length);
	deps.log(`covers: ${rows.length} entries`);
	if (options.dryRun) {
		for (const row of rows) {
			deps.log(dryRunLine(row));
		}
		return stats;
	}
	if (!services) {
		throw new Error(R2_MISSING_MESSAGE);
	}
	if (!(await services.browser())) {
		throw new Error(
			"covers: no Chromium for screenshots. Install Playwright's Chromium or set COVERS_CHROMIUM_PATH."
		);
	}
	const job = await startStageJob(deps, "covers", "bulk", rows.length);
	const coverOne = async (row: CoverEntry) => {
		try {
			const outcome = await resolveCover(row, services);
			await saveCover(deps, row, outcome, services.now());
			countOutcome(stats, outcome);
			deps.log(describe(row, outcome));
		} catch (error) {
			stats.errors++;
			deps.log(`covers: failed ${row.kind}/${row.slug}: ${short(error)}`);
		} finally {
			await job.progress(stats);
		}
	};
	await runTrackedStagePool({
		stage: "covers",
		items: rows,
		concurrency: options.concurrency ?? DEFAULT_COVER_CONCURRENCY,
		work: coverOne,
		job,
		started,
		stats,
	});
	return stats;
}

/**
 * Cover of an entry the extract stage just wrote, then the pictures of its
 * app store listing in the places left (app-store-pictures.ts). Never fails the item:
 * a problem is logged and the entry keeps its pending cover for the
 * covers stage.
 */
export async function coverNewEntry(
	deps: PipelineDeps,
	entryId: string
): Promise<void> {
	const services = deps.covers;
	if (!services) {
		return;
	}
	try {
		const entry: CoverEntry | null = await deps.models.Entry.findById(entryId)
			.select(COVER_FIELDS)
			.lean();
		if (!entry) {
			return;
		}
		const outcome = await resolveCover(entry, services);
		await saveCover(deps, entry, outcome, services.now());
		deps.log(describe(entry, outcome));
		if (services.stores) {
			await addStorePictures(deps, entryId, services, services.stores);
		}
	} catch (error) {
		deps.log(`covers: kept the pending cover of ${entryId}: ${short(error)}`);
	}
}
