/**
 * GitHub watch: records the head commit of every entry with a GitHub
 * repoUrl and notices new commits. A changed component library is
 * discovered again; other kinds only get `github.changedAt`. Components
 * linked to a library carry the library's repoUrl and are not checked on
 * their own: the library's check covers them. The new commit of a library
 * is only recorded once its components were read, so a failed read is tried
 * again at the next check.
 */
import { errorMessage } from "../error-text.ts";
import type { DiscoveryNetwork, DiscoveryRunState } from "./discover-types.ts";
import {
	fetchGithubHead,
	type GithubHeadNetwork,
	type GithubHeadResult,
} from "./github-refs.ts";
import { parseGithubRepoUrl } from "./github-tree.ts";
import { runLanes, syncOneLibrary } from "./run.ts";
import type { EntryModel, LibraryRow } from "./sync.ts";
import { LIBRARY_FIELDS } from "./sync.ts";

export const GITHUB_WATCH_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const GITHUB_WATCH_CONCURRENCY = 4;
export const GITHUB_WATCH_DELAY_MS = 250;
export const DEFAULT_GITHUB_WATCH_LIMIT = 50;
const GITHUB_REPO_URL_RE = /^https:\/\/(www\.)?github\.com\/[^/]+\/[^/]+/i;
const ERROR_LENGTH = 300;

export interface GithubWatchOptions {
	concurrency?: number;
	delayMs?: number;
	limit?: number;
	log?: (line: string) => void;
	network?: GithubHeadNetwork;
	now?: () => Date;
	/**
	 * Called for a component library whose head commit changed. When it
	 * throws, the library is due again at the next check.
	 */
	onLibraryChanged?: (library: LibraryRow) => Promise<void>;
}

export interface GithubWatchStats {
	changed: number;
	checked: number;
	errors: number;
	/** Entries whose repoUrl is not a repository URL; no request was made. */
	invalid: number;
	librariesResynced: number;
	reachable: number;
	unavailable: number;
	unavailableRepos: string[];
}

/**
 * Entries due for a check: never checked, or checked six hours ago or more.
 * Components linked to a library are left to the library's check.
 */
export function githubWatchFilter(now: Date): Record<string, unknown> {
	return {
		repoUrl: { $regex: GITHUB_REPO_URL_RE.source, $options: "i" },
		status: { $ne: "archived" },
		parentLibraryId: null,
		$or: [
			{ "github.checkedAt": { $exists: false } },
			{
				"github.checkedAt": {
					$lte: new Date(now.getTime() - GITHUB_WATCH_INTERVAL_MS),
				},
			},
		],
	};
}

/** Owner and repository of a URL the strict parser refuses, so the check is still recorded. */
function looseRef(repoUrl: string): { owner: string; repo: string } {
	const parts = new URL(repoUrl).pathname.split("/");
	return { owner: parts[1] || "unknown", repo: parts[2] || "unknown" };
}

// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
type Row = any;

/** A head check, or "invalid" when the repoUrl could not be parsed. */
export type GithubWatchResult =
	| GithubHeadResult
	| { reason: string; status: "invalid" };

export function githubWatchUpdate(
	row: Row,
	ref: { owner: string; repo: string },
	result: GithubWatchResult,
	now: Date
): { changed: boolean; update: Record<string, unknown> } {
	const previous = row.github ?? {};
	if (result.status !== "ok") {
		return {
			changed: false,
			update: {
				$set: {
					github: {
						...previous,
						owner: previous.owner ?? ref.owner,
						repo: previous.repo ?? ref.repo,
						checkedAt: now,
						status: result.status,
						error: result.reason.slice(0, ERROR_LENGTH),
					},
				},
			},
		};
	}
	const changed = Boolean(
		previous.headSha && result.sha && previous.headSha !== result.sha
	);
	const github: Record<string, unknown> = {
		...previous,
		owner: result.moved?.owner ?? ref.owner,
		repo: result.moved?.repo ?? ref.repo,
		checkedAt: now,
		status: "ok",
	};
	github.error = undefined;
	if (result.sha) {
		github.headSha = result.sha;
	}
	if (result.defaultBranch) {
		github.defaultBranch = result.defaultBranch;
	}
	if (changed) {
		github.changedAt = now;
	}
	for (const key of Object.keys(github)) {
		if (github[key] === undefined) {
			delete github[key];
		}
	}
	return { changed, update: { $set: { github } } };
}

/** The same check with the commit seen before, so the change is noticed again. */
function withSeenHead(
	update: Record<string, unknown>,
	row: Row
): Record<string, unknown> {
	const { changedAt: _changedAt, ...github } = (
		update.$set as { github: Record<string, unknown> }
	).github;
	const seen = {
		headSha: row.github.headSha,
		...(row.github.changedAt ? { changedAt: row.github.changedAt } : {}),
	};
	return { $set: { github: { ...github, ...seen } } };
}

/**
 * Reads the components of a changed library again. Discovery answers a site
 * that is down with no components instead of an error, so finding none for a
 * library that has some is a failed read.
 */
export async function resyncChangedLibrary(
	Entry: EntryModel,
	library: LibraryRow,
	network: DiscoveryNetwork,
	state: DiscoveryRunState,
	now: Date
): Promise<void> {
	const result = await syncOneLibrary(Entry, library, network, state, {
		now,
		ref: "github-watch",
	});
	// The AI fallback found what discovery cannot read: nothing to try again.
	if (result.source !== "none" || library.componentSource === "ai") {
		return;
	}
	const known = await Entry.findOne({
		kind: "component",
		parentLibraryId: library._id,
	})
		.select("_id")
		.lean();
	if (known) {
		throw new Error(`no components found (${result.notes.join("; ")})`);
	}
}

/**
 * One watch run: at most `limit` due entries, oldest check first, four at
 * a time with a short pause. Reads only the first ref line of the public
 * git advertisement, never the GitHub API.
 */
export async function runGithubWatch(
	Entry: EntryModel,
	options: GithubWatchOptions = {}
): Promise<GithubWatchStats> {
	const now = options.now ?? (() => new Date());
	const log = options.log ?? (() => undefined);
	const network = options.network ?? undefined;
	const rows: Row[] = await Entry.find(githubWatchFilter(now()))
		.select(`${LIBRARY_FIELDS} kind github`)
		.sort({ "github.checkedAt": 1, _id: 1 })
		.limit(options.limit ?? DEFAULT_GITHUB_WATCH_LIMIT)
		.lean();
	const stats: GithubWatchStats = {
		changed: 0,
		checked: 0,
		errors: 0,
		invalid: 0,
		librariesResynced: 0,
		reachable: 0,
		unavailable: 0,
		unavailableRepos: [],
	};
	log(`github-watch: ${rows.length} entries due`);
	await runLanes(
		rows,
		options.concurrency ?? GITHUB_WATCH_CONCURRENCY,
		options.delayMs ?? GITHUB_WATCH_DELAY_MS,
		async (row) => {
			const strict = parseGithubRepoUrl(row.repoUrl);
			const ref = strict ?? looseRef(row.repoUrl);
			const result: GithubWatchResult = strict
				? await fetchGithubHead(strict, network)
				: { reason: "not a repository URL", status: "invalid" };
			const checkedAt = now();
			const { changed, update } = githubWatchUpdate(
				row,
				ref,
				result,
				checkedAt
			);
			const onLibraryChanged =
				changed && row.kind === "component-library"
					? options.onLibraryChanged
					: undefined;
			await Entry.updateOne(
				{ _id: row._id },
				onLibraryChanged ? withSeenHead(update, row) : update
			);
			stats.checked++;
			if (result.status === "ok") {
				stats.reachable++;
			} else if (result.status === "invalid") {
				// A catalog data problem, recorded on the entry and counted, not
				// logged on every run.
				stats.invalid++;
			} else if (result.status === "unavailable") {
				stats.unavailable++;
				stats.unavailableRepos.push(
					`${ref.owner}/${ref.repo} (${row.kind} ${row.slug}): ${result.reason}`
				);
			} else {
				stats.errors++;
				log(`github-watch: ${ref.owner}/${ref.repo} error: ${result.reason}`);
			}
			if (!(changed && result.status === "ok")) {
				return;
			}
			stats.changed++;
			log(
				`github-watch: ${ref.owner}/${ref.repo} has new commits (${row.kind} ${row.slug})`
			);
			if (onLibraryChanged) {
				try {
					await onLibraryChanged(row as LibraryRow);
					await Entry.updateOne(
						{ _id: row._id },
						{
							$set: {
								"github.changedAt": checkedAt,
								"github.headSha": result.sha,
							},
						}
					);
					stats.librariesResynced++;
				} catch (error) {
					stats.errors++;
					log(
						`github-watch: resync of ${row.slug} failed: ${errorMessage(error)}`
					);
				}
			}
		}
	);
	return stats;
}
