import { createHash } from "node:crypto";
import { errorLine } from "../error-text.ts";
import type { StoreReader } from "./app-store.ts";
import { canonicalizeUrl } from "./canonical-url.ts";
import {
	githubRepoOf,
	githubSocialPreview,
	type SourceContent,
} from "./content.ts";
import type { CoverBrowser } from "./cover-browser.ts";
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
import type { FetchedImage } from "./guarded-fetch.ts";
import { readPageMeta } from "./page-text.ts";

const GITHUB_PATH_RE = /^\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/.*)?$/;
const README_TRIES = 4;
const GITHUB_CARD_RETRY_MS = 2000;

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
	/**
	 * Whether a stored picture is gone for good or is no picture at all
	 * (picture-check.ts). Unset in tests that keep every picture.
	 */
	isDeadPicture?: (url: string) => Promise<boolean>;
	now: () => Date;
	sleep: (ms: number) => Promise<void>;
	/** Reads app store listings. Unset in tests, which then ask no store. */
	stores?: StoreReader;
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
	/** Stored pictures of the entry that can never be shown, not kept. */
	dead?: string[];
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

export function short(error: unknown): string {
	return errorLine(error, 160);
}

function splitFullName(fullName: string): [string, string] {
	const [owner = "", repo = ""] = fullName.split("/");
	return [owner, repo];
}

export interface CoverRun {
	candidates: CoverCandidate[];
	/** Addresses on other sites that now have a copy in our own storage. */
	copied: Set<string>;
	failures: CoverFailure[];
	/** The content of the source pictures stored in this run (fileKey). */
	files: Set<string>;
	store: (
		bytes: Uint8Array,
		suffix: string,
		contentType: string
	) => Promise<string>;
}

function fileKey(bytes: Uint8Array): string {
	return createHash("sha256").update(bytes).digest("hex");
}

export async function screenshotRule(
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

export async function pageOgImage(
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

export async function ogRule(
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
		run.files.add(fileKey(image.bytes));
		run.copied.add(ogUrl);
	} catch (error) {
		run.failures.push({ rule: "og", reason: "fetch", detail: short(error) });
	}
}

export async function readmeRule(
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
	let sameFile = false;
	for (const pick of picks) {
		try {
			const image = await services.fetchImage(pick);
			if (run.files.has(fileKey(image.bytes))) {
				// The website's preview picture, under another address.
				run.copied.add(pick);
				sameFile = true;
				continue;
			}
			if (isGoodReadmeImage(image.size)) {
				run.candidates.push({
					source: "readme",
					url: await run.store(image.bytes, "-readme", image.contentType),
				});
				run.copied.add(pick);
				return;
			}
		} catch {
			// Try the next image.
		}
	}
	run.failures.push({
		rule: "readme",
		reason: sameFile ? "same-picture" : "no-large-image",
	});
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

/** The stored pictures of an entry that can never be shown. */
async function deadPictures(
	entry: CoverEntry,
	services: CoverServices
): Promise<string[]> {
	const { isDeadPicture } = services;
	if (!isDeadPicture) {
		return [];
	}
	const stored = [...new Set([entry.ogImage, ...(entry.screenshots ?? [])])];
	const urls = stored.filter((url): url is string =>
		Boolean(url?.startsWith("https://"))
	);
	const checks = await Promise.all(urls.map((url) => isDeadPicture(url)));
	return urls.filter((_url, index) => checks[index]);
}

export async function publicWebsite(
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
		copied: new Set(),
		failures: [],
		files: new Set(),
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
	const dead = await deadPictures(entry, services);
	const keep = [entry.ogImage, ...(entry.screenshots ?? [])].filter(
		(url): url is string =>
			typeof url === "string" &&
			url !== "" &&
			!isGithubCard(url) &&
			!url.startsWith("data:") &&
			!url.includes(ownKey) &&
			!run.copied.has(url) &&
			!dead.includes(url)
	);
	const githubUrl = github
		? (canonicalizeUrl(github.htmlUrl) ?? repoUrl)
		: repoUrl;
	return {
		cover: assembleCover(run.candidates, keep, browserMissing),
		...(dead.length > 0 ? { dead } : {}),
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
