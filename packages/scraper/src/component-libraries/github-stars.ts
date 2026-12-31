/**
 * GitHub stars: reads the star count of every published entry with a GitHub
 * repoUrl from the GitHub API and keeps it on `github.stars`, so cards and
 * entry pages can show it. The same answer says when the repository last
 * received a push; that goes on `github.pushedAt`, the "recently updated"
 * order of the lists. Each run takes the entries read longest ago (never
 * read first). GitHub reads use only the public token, never a personal one.
 */
import { errorMessage } from "../error-text.ts";
import { parseGithubRepoUrl } from "./github-tree.ts";
import { runLanes } from "./run.ts";
import type { EntryModel } from "./sync.ts";

/** Stars are read again after a day; they move slowly. */
export const GITHUB_STARS_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_GITHUB_STARS_LIMIT = 100;
/** The most entries one cron call may read. */
export const MAX_GITHUB_STARS_LIMIT = 1000;
/** After a failure that may pass, an entry is due again this much later. */
export const GITHUB_STARS_RETRY_MS = 60 * 60 * 1000;
const GITHUB_STARS_CONCURRENCY = 4;
const GITHUB_STARS_DELAY_MS = 100;
const GITHUB_REPO_URL_RE = /^https:\/\/(www\.)?github\.com\/[^/]+\/[^/]+/i;
const REQUEST_TIMEOUT_MS = 15_000;

export type GithubStarsResult =
	| { pushedAt?: Date; stars: number; status: "ok" }
	/** Gone, private or renamed away: there is nothing to count. */
	| { status: "unavailable" }
	/** GitHub refused for the rate limit: stop the run, try later. */
	| { status: "limited" }
	/** GitHub refused the token: every other read would end the same way. */
	| { status: "refused" }
	/** `lasting` when the same read would fail again: no early retry. */
	| { lasting?: boolean; reason: string; status: "error" };

export type GithubStarsFetch = (
	url: string,
	init: RequestInit
) => Promise<Response>;

export interface GithubStarsOptions {
	fetch?: GithubStarsFetch;
	limit?: number;
	log?: (line: string) => void;
	now?: () => Date;
	/** The public-only GitHub token; without one GitHub allows 60 reads an hour. */
	token?: string;
}

export interface GithubStarsStats {
	errors: number;
	/** True when GitHub's rate limit ended the run early. */
	limited: boolean;
	read: number;
	unavailable: number;
	updated: number;
}

/** Published entries with a GitHub repository whose stars are due. */
export function githubStarsFilter(now: Date): Record<string, unknown> {
	return {
		repoUrl: { $regex: GITHUB_REPO_URL_RE.source, $options: "i" },
		status: "published",
		parentLibraryId: null,
		$or: [
			{ "github.starsCheckedAt": { $exists: false } },
			{
				"github.starsCheckedAt": {
					$lte: new Date(now.getTime() - GITHUB_STARS_INTERVAL_MS),
				},
			},
		],
	};
}

/** The moment of an ISO date from GitHub, or undefined for anything else. */
function githubDate(value: unknown): Date | undefined {
	if (typeof value !== "string") {
		return;
	}
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? undefined : date;
}

/** True for GitHub's rate limits: the hourly one and the one for bursts. */
function isLimited(res: Response): boolean {
	return (
		res.status === 429 ||
		(res.status === 403 &&
			(res.headers.get("x-ratelimit-remaining") === "0" ||
				res.headers.has("retry-after")))
	);
}

/** The star count and the last push of one repository from the GitHub API. */
export async function fetchGithubStars(
	ref: { owner: string; repo: string },
	options: { fetch?: GithubStarsFetch; token?: string } = {}
): Promise<GithubStarsResult> {
	const doFetch = options.fetch ?? ((url, init) => fetch(url, init));
	const headers: Record<string, string> = {
		Accept: "application/vnd.github+json",
		"User-Agent": "updatenight-stars",
	};
	if (options.token) {
		headers.Authorization = `token ${options.token}`;
	}
	let res: Response;
	try {
		res = await doFetch(
			`https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`,
			{ headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
		);
	} catch (error) {
		return { reason: errorMessage(error), status: "error" };
	}
	if (res.status === 404 || res.status === 451) {
		return { status: "unavailable" };
	}
	if (isLimited(res)) {
		return { status: "limited" };
	}
	if (res.status === 401) {
		return { status: "refused" };
	}
	if (!res.ok) {
		return {
			reason: `GitHub answered ${res.status}`,
			status: "error",
			...(res.status < 500 ? { lasting: true } : {}),
		};
	}
	const data = (await res.json().catch(() => null)) as {
		private?: boolean;
		pushed_at?: unknown;
		stargazers_count?: unknown;
	} | null;
	if (data?.private) {
		return { status: "unavailable" };
	}
	const stars = data?.stargazers_count;
	if (typeof stars !== "number" || !Number.isFinite(stars) || stars < 0) {
		return { reason: "no star count in the answer", status: "error" };
	}
	const pushedAt = githubDate(data?.pushed_at);
	return { stars, status: "ok", ...(pushedAt ? { pushedAt } : {}) };
}

/**
 * The time to store as "read at". After a failure that may pass it is a day
 * minus an hour ago: due again in an hour, behind the entries that wait
 * longer, so a repository that keeps failing does not block the queue.
 */
function checkedAt(result: GithubStarsResult, now: Date): Date {
	return result.status === "error" && !result.lasting
		? new Date(now.getTime() - GITHUB_STARS_INTERVAL_MS + GITHUB_STARS_RETRY_MS)
		: now;
}

/**
 * The update for one entry. A count is kept until a new one is read: an
 * error leaves it as it is, and a gone repository loses it.
 */
export function githubStarsUpdate(
	ref: { owner: string; repo: string },
	hasGithub: boolean,
	result: GithubStarsResult,
	now: Date
): Record<string, unknown> {
	const set: Record<string, unknown> = {
		"github.starsCheckedAt": checkedAt(result, now),
	};
	const unset: Record<string, ""> = {};
	if (!hasGithub) {
		// The github sub-document needs its owner and repo.
		set["github.owner"] = ref.owner;
		set["github.repo"] = ref.repo;
	}
	if (result.status === "ok") {
		set["github.stars"] = result.stars;
		if (result.pushedAt) {
			set["github.pushedAt"] = result.pushedAt;
		}
	} else if (result.status === "unavailable") {
		unset["github.stars"] = "";
	}
	return Object.keys(unset).length > 0
		? { $set: set, $unset: unset }
		: { $set: set };
}

// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
type Row = any;

/**
 * One star run: at most `limit` due entries, read longest ago first, four at
 * a time. Stops starting new reads when GitHub reports its rate limit or
 * refuses the token, and leaves those entries due for the next run.
 */
export async function runGithubStars(
	Entry: EntryModel,
	options: GithubStarsOptions = {}
): Promise<GithubStarsStats> {
	const now = options.now ?? (() => new Date());
	const log = options.log ?? (() => undefined);
	const rows: Row[] = await Entry.find(githubStarsFilter(now()))
		.select("slug kind repoUrl github")
		.sort({ "github.starsCheckedAt": 1, _id: 1 })
		.limit(options.limit ?? DEFAULT_GITHUB_STARS_LIMIT)
		.lean();
	const stats: GithubStarsStats = {
		errors: 0,
		limited: false,
		read: 0,
		unavailable: 0,
		updated: 0,
	};
	let refused = false;
	log(`github-stars: ${rows.length} entries due`);
	await runLanes(
		rows,
		GITHUB_STARS_CONCURRENCY,
		GITHUB_STARS_DELAY_MS,
		async (row) => {
			if (stats.limited || refused) {
				return;
			}
			const ref = parseGithubRepoUrl(row.repoUrl);
			if (!ref) {
				// Not a repository address: mark it read so it does not block the queue.
				await Entry.updateOne(
					{ _id: row._id },
					{ $set: { "github.starsCheckedAt": now() } }
				).catch(() => undefined);
				stats.unavailable++;
				return;
			}
			const result = await fetchGithubStars(ref, {
				fetch: options.fetch,
				token: options.token,
			});
			if (result.status === "limited") {
				stats.limited = true;
				log("github-stars: GitHub rate limit reached, stopping this run");
				return;
			}
			stats.read++;
			if (result.status === "refused") {
				stats.errors++;
				refused = true;
				return;
			}
			if (result.status === "error") {
				stats.errors++;
				log(`github-stars: ${ref.owner}/${ref.repo}: ${result.reason}`);
			} else if (result.status === "unavailable") {
				stats.unavailable++;
			} else {
				stats.updated++;
			}
			await Entry.updateOne(
				{ _id: row._id },
				githubStarsUpdate(ref, Boolean(row.github?.owner), result, now())
			);
		}
	);
	if (refused) {
		log("github-stars: GitHub refused the token (401), stopped this run");
	}
	return stats;
}
