/**
 * The covers stage: gives each catalog entry a real cover. In rule order a
 * screenshot of the project's own website, the site's og:image, a large
 * README image, and the GitHub preview card only as the last resort. Every
 * image is uploaded to R2; a data: URL is never stored.
 *
 *   bun run bulk covers [--limit N] [--concurrency N] [--only-github-cards] [--force] [--dry-run]
 */
import { setTimeout as sleepFor } from "node:timers/promises";
import type { CoverSource } from "@updatenight/types/entry";
import {
	assertPublicHttpsUrl,
	fetchPublicHtml,
} from "../component-libraries.ts";
import { canonicalizeUrl } from "./canonical-url.ts";
import {
	githubRepoOf,
	githubSocialPreview,
	type SourceContent,
} from "./content.ts";
import { type CoverBrowser, launchCoverBrowser } from "./cover-browser.ts";
import {
	assembleCover,
	asWebsite,
	type CoverCandidate,
	type CoverFields,
	chooseWebsite,
	isGithubCard,
	isGithubUrl,
	isGoodOgImage,
	isGoodReadmeImage,
	pickReadmeImages,
	readmeRawBase,
	type WebsiteChoice,
	websiteFields,
} from "./covers-rules.ts";
import { errorText, type PipelineDeps } from "./deps.ts";
import { type FetchedImage, fetchPublicImage } from "./guarded-fetch.ts";
import { startStageJob } from "./job.ts";
import { readPageMeta } from "./page-text.ts";
import { runPool } from "./run-pool.ts";
import type { StageResult } from "./triage.ts";

export const DEFAULT_COVER_CONCURRENCY = 3;
const GITHUB_PATH_RE = /^\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/.*)?$/;
const README_TRIES = 4;
const GITHUB_CARD_PREFIX = "^https://opengraph\\.githubassets\\.com/";
const GITHUB_CARD_RETRY_MS = 2000;

export const R2_MISSING_MESSAGE =
	"R2 is not configured. The covers stage uploads every image to R2 and never stores a data: URL; set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET and R2_PUBLIC_URL.";

/** The entry fields the cover rules read. */
export interface CoverEntry {
	_id?: unknown;
	coverSource?: string;
	docsUrl?: string;
	homepageUrl?: string;
	kind: string;
	ogImage?: string;
	repoUrl?: string;
	screenshots?: string[];
	slug: string;
}

export interface CoverServices {
	/** The screenshot browser, or null where Playwright is not available. */
	browser: () => Promise<CoverBrowser | null>;
	/** Whether a URL passes the public URL guard. */
	checkUrl: (url: string) => Promise<boolean>;
	close: () => Promise<void>;
	/** GitHub repo info and README (the bulk content reader). */
	fetchContent: (url: string) => Promise<SourceContent>;
	fetchHtml: (url: string) => Promise<{ html: string; url: string }>;
	fetchImage: (url: string) => Promise<FetchedImage>;
	now: () => Date;
	sleep: (ms: number) => Promise<void>;
	/** Uploads to R2 and returns the public URL; throws when it cannot. */
	upload: (
		bytes: Uint8Array,
		key: string,
		contentType: string
	) => Promise<string>;
}

export type CoverRule = "screenshot" | "page" | "og" | "readme" | "github-card";

export interface CoverFailure {
	detail?: string;
	reason: string;
	rule: CoverRule;
}

export interface CoverOutcome {
	cover: CoverFields | null;
	/** homepageUrl and repoUrl when they change (website found, repo kept). */
	entryFields: { homepageUrl?: string; repoUrl?: string };
	failures: CoverFailure[];
	website: WebsiteChoice | null;
}

/** The canonical https://github.com/<owner>/<repo> of a GitHub URL. */
export function githubRepoUrl(value: string | undefined): string | undefined {
	if (!(value && isGithubUrl(value))) {
		return;
	}
	const match = GITHUB_PATH_RE.exec(new URL(value).pathname);
	if (!(match?.[1] && match[2])) {
		return;
	}
	const url = `https://github.com/${match[1]}/${match[2]}`;
	return githubRepoOf(url) ? url : undefined;
}

function extensionFor(contentType: string): string {
	const subtype = contentType.split("/")[1]?.split(";")[0] ?? "jpg";
	return subtype === "jpeg" ? "jpg" : subtype;
}

function short(error: unknown): string {
	return errorText(error).split("\n")[0]?.slice(0, 160) ?? "";
}

function splitFullName(fullName: string): [string, string] {
	const [owner = "", repo = ""] = fullName.split("/");
	return [owner, repo];
}

interface CoverRun {
	candidates: CoverCandidate[];
	failures: CoverFailure[];
	store: (
		bytes: Uint8Array,
		suffix: string,
		contentType: string
	) => Promise<string>;
}

async function screenshotRule(
	run: CoverRun,
	services: CoverServices,
	website: WebsiteChoice
): Promise<{ browserMissing: boolean; ogUrl?: string }> {
	const browser = await services.browser();
	if (!browser) {
		return { browserMissing: true };
	}
	const shot = await browser.capture(website.url);
	if (shot.ok) {
		run.candidates.push({
			source: "screenshot",
			url: await run.store(shot.jpeg, "", "image/jpeg"),
		});
	} else {
		run.failures.push({
			rule: "screenshot",
			reason: shot.reason,
			...(shot.detail ? { detail: shot.detail } : {}),
		});
	}
	return { browserMissing: false, ogUrl: shot.ogImage };
}

async function pageOgImage(
	run: CoverRun,
	services: CoverServices,
	website: WebsiteChoice
): Promise<string | undefined> {
	try {
		const page = await services.fetchHtml(website.url);
		return readPageMeta(page.html, page.url).image;
	} catch (error) {
		run.failures.push({
			rule: "page",
			reason: "unreadable",
			detail: short(error),
		});
		return;
	}
}

async function ogRule(
	run: CoverRun,
	services: CoverServices,
	ogUrl: string
): Promise<void> {
	if (isGithubCard(ogUrl)) {
		run.failures.push({ rule: "og", reason: "github-card" });
		return;
	}
	try {
		const image = await services.fetchImage(ogUrl);
		if (!isGoodOgImage(ogUrl, image.size)) {
			run.failures.push({
				rule: "og",
				reason: "small-or-logo",
				detail: `${image.size.width}x${image.size.height}`,
			});
			return;
		}
		run.candidates.push({
			source: "og",
			url: await run.store(image.bytes, "-og", image.contentType),
		});
	} catch (error) {
		run.failures.push({ rule: "og", reason: "fetch", detail: short(error) });
	}
}

async function readmeRule(
	run: CoverRun,
	services: CoverServices,
	fullName: string,
	readme: string
): Promise<void> {
	const [owner, repo] = splitFullName(fullName);
	const picks = pickReadmeImages(
		readme,
		readmeRawBase(owner, repo),
		README_TRIES
	);
	if (picks.length === 0) {
		run.failures.push({ rule: "readme", reason: "no-image" });
		return;
	}
	for (const pick of picks) {
		try {
			const image = await services.fetchImage(pick);
			if (isGoodReadmeImage(image.size)) {
				run.candidates.push({
					source: "readme",
					url: await run.store(image.bytes, "-readme", image.contentType),
				});
				return;
			}
		} catch {
			// Try the next image.
		}
	}
	run.failures.push({ rule: "readme", reason: "no-large-image" });
}

async function githubCardRule(
	run: CoverRun,
	services: CoverServices,
	fullName: string
): Promise<void> {
	const [owner, repo] = splitFullName(fullName);
	const cardUrl = githubSocialPreview(owner, repo);
	try {
		// GitHub renders the card on demand; a first request can time out, so
		// one retry after a short pause.
		const image = await services.fetchImage(cardUrl).catch(async () => {
			await services.sleep(GITHUB_CARD_RETRY_MS);
			return services.fetchImage(cardUrl);
		});
		run.candidates.push({
			source: "github-card",
			url: await run.store(image.bytes, "-card", image.contentType),
		});
	} catch (error) {
		run.failures.push({
			rule: "github-card",
			reason: "fetch",
			detail: short(error),
		});
	}
}

async function publicWebsite(
	services: CoverServices,
	value: string | undefined
): Promise<string | undefined> {
	const site = asWebsite(value);
	if (!site) {
		return;
	}
	return (await services.checkUrl(site)) ? site : undefined;
}

/**
 * Finds the cover of one entry by the rules and uploads every image it
 * uses. Throws only for problems worth a retry (GitHub unreadable, an R2
 * upload that failed); a rule that finds nothing is a failure in the
 * outcome, and the next rule runs.
 */
export async function resolveCover(
	entry: CoverEntry,
	services: CoverServices
): Promise<CoverOutcome> {
	const base = `covers/${entry.kind}/${entry.slug}`;
	const version = services.now().getTime().toString(36);
	const run: CoverRun = {
		candidates: [],
		failures: [],
		store: async (bytes, suffix, contentType) => {
			const url = await services.upload(
				bytes,
				`${base}${suffix}.${extensionFor(contentType)}`,
				contentType
			);
			return `${url}?v=${version}`;
		},
	};

	const repoUrl =
		githubRepoUrl(entry.repoUrl) ?? githubRepoUrl(entry.homepageUrl);
	let repo: SourceContent | undefined;
	if (repoUrl) {
		repo = await services.fetchContent(repoUrl);
		if (repo.state === "unreadable") {
			throw new Error(`GitHub repo unreadable: ${repo.error ?? "unknown"}`);
		}
	}
	const github = repo?.state === "ok" ? repo.github : undefined;
	const repoHomepage = await publicWebsite(services, github?.homepage);
	const homepage = await publicWebsite(services, entry.homepageUrl);
	const website = chooseWebsite({
		homepageUrl: homepage,
		repoHomepage,
		docsUrl: entry.docsUrl,
	});

	let browserMissing = false;
	if (website) {
		const shot = await screenshotRule(run, services, website);
		browserMissing = shot.browserMissing;
		const ogUrl = shot.ogUrl ?? (await pageOgImage(run, services, website));
		if (ogUrl) {
			await ogRule(run, services, ogUrl);
		}
	}
	if (github && repo?.readme) {
		await readmeRule(run, services, github.fullName, repo.readme);
	}
	if (run.candidates.length === 0 && github) {
		await githubCardRule(run, services, github.fullName);
	}

	const ownKey = `/${base}`;
	const keep = [entry.ogImage, ...(entry.screenshots ?? [])].filter(
		(url): url is string =>
			Boolean(url) &&
			!isGithubCard(url) &&
			!url?.startsWith("data:") &&
			!url?.includes(ownKey)
	);
	const githubUrl = github
		? (canonicalizeUrl(github.htmlUrl) ?? repoUrl)
		: repoUrl;
	return {
		cover: assembleCover(run.candidates, keep, browserMissing),
		entryFields: websiteFields({
			githubUrl,
			homepageUrl: entry.homepageUrl,
			repoHomepage,
			repoUrl: entry.repoUrl,
		}),
		failures: run.failures,
		website,
	};
}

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
		now: () => new Date(),
		sleep: async (ms) => {
			await sleepFor(ms);
		},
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
	if (outcome.cover) {
		set.ogImage = outcome.cover.ogImage;
		set.screenshots = outcome.cover.screenshots;
		set.coverSource = outcome.cover.coverSource;
	}
	if (Object.keys(set).length === 0) {
		return;
	}
	await deps.models.Entry.updateOne(
		{ _id: entry._id },
		{ $set: set },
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
		.select({
			kind: 1,
			slug: 1,
			homepageUrl: 1,
			repoUrl: 1,
			docsUrl: 1,
			ogImage: 1,
			screenshots: 1,
			coverSource: 1,
		})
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
	try {
		await runPool(
			rows,
			options.concurrency ?? DEFAULT_COVER_CONCURRENCY,
			coverOne,
			() => false
		);
	} catch (error) {
		stats.seconds = (Date.now() - started) / 1000;
		await job.fail(error);
		throw error;
	}
	stats.seconds = (Date.now() - started) / 1000;
	await job.progress(stats);
	await job.finish();
	return stats;
}

/**
 * Cover of an entry the extract stage just wrote. Never fails the item:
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
			.select({
				kind: 1,
				slug: 1,
				homepageUrl: 1,
				repoUrl: 1,
				docsUrl: 1,
				ogImage: 1,
				screenshots: 1,
				coverSource: 1,
			})
			.lean();
		if (!entry) {
			return;
		}
		const outcome = await resolveCover(entry, services);
		await saveCover(deps, entry, outcome, services.now());
		deps.log(describe(entry, outcome));
	} catch (error) {
		deps.log(`covers: kept the pending cover of ${entryId}: ${short(error)}`);
	}
}
