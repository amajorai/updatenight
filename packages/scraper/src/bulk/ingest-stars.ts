import type { PipelineDeps } from "./deps.ts";
import { loadEntryIndex } from "./extract.ts";
import {
	filterStarShares,
	type StarSkipCounts,
} from "./github-stars-source.ts";
import { GITHUB_STARS_CHANNEL, type UrlShare } from "./shares.ts";

// The GitHub stars steps of ingest: leave out the stars the chat scrape
// already handled, and close older rows of repos that are private.

async function distinctUrls(
	deps: PipelineDeps,
	filter: object,
	urls: readonly string[]
): Promise<Set<string>> {
	const found: string[] = await deps.models.RawSource.distinct("url", {
		...filter,
		url: { $in: [...urls] },
	});
	return new Set(found);
}

interface GithubRow {
	entryId?: unknown;
	newsId?: unknown;
	processed?: boolean;
	rawPayload?: { channelName?: string };
	triage?: unknown;
	url?: string;
}

/**
 * A GitHub row the import may write to: its own, or one the old cron route
 * stored and nothing ever read. A row of the old one-at-a-time import that
 * was handled, or became an entry, is not.
 */
export function isOpenStarRow(row: GithubRow): boolean {
	return (
		row.rawPayload?.channelName === GITHUB_STARS_CHANNEL ||
		(row.processed === false && !(row.entryId || row.newsId || row.triage))
	);
}

/**
 * Leaves out the stars the chat scrape already handled: a live Discord or
 * Telegram row for the URL, a catalog entry, or a handled row of the
 * old GitHub import. Stars that already have a star row pass, so a rerun
 * changes nothing.
 */
export async function skipHandledStars(
	deps: PipelineDeps,
	shares: readonly UrlShare[]
): Promise<{ counts: StarSkipCounts; kept: UrlShare[] }> {
	const stars = shares.filter((share) => share.kind === "github");
	const others = shares.filter((share) => share.kind !== "github");
	if (stars.length === 0) {
		return {
			counts: { skippedShared: 0, skippedCatalog: 0, skippedLegacy: 0 },
			kept: others,
		};
	}
	const urls = stars.map((share) => share.url);
	const [starUrls, chatUrls, oldRows, entries] = await Promise.all([
		distinctUrls(
			deps,
			{ kind: "github", "rawPayload.channelName": GITHUB_STARS_CHANNEL },
			urls
		),
		distinctUrls(
			deps,
			{
				kind: { $in: ["discord", "telegram"] },
				mergedInto: { $exists: false },
			},
			urls
		),
		deps.models.RawSource.find({
			kind: "github",
			"rawPayload.channelName": { $ne: GITHUB_STARS_CHANNEL },
			url: { $in: urls },
		})
			.select({ url: 1, processed: 1, entryId: 1, newsId: 1, triage: 1 })
			.lean() as Promise<GithubRow[]>,
		loadEntryIndex(deps),
	]);
	const legacyUrls = new Set(
		oldRows.filter((row) => !isOpenStarRow(row)).map((row) => String(row.url))
	);
	const filtered = filterStarShares(stars, {
		starUrls,
		chatUrls,
		legacyUrls,
		entries,
	});
	return { counts: filtered.counts, kept: [...others, ...filtered.kept] };
}

/** The triage skip reason of a star row whose repo is private. */
export const PRIVATE_REPO_SKIP = "private repository";

/**
 * Closes the star rows of older runs whose repo is private, when triage or
 * extract would still read them: no triage yet, or triaged and not yet
 * written. Rows already handled are left as they are, as evidence.
 */
export async function closePrivateStarRows(
	deps: PipelineDeps,
	privateUrls: readonly string[]
): Promise<number> {
	if (privateUrls.length === 0) {
		return 0;
	}
	const { RawSource } = deps.models;
	const rows: Array<{ _id: unknown }> = await RawSource.find({
		kind: "github",
		"rawPayload.channelName": GITHUB_STARS_CHANNEL,
		url: { $in: [...privateUrls] },
		$or: [{ triage: { $exists: false } }, { processed: false }],
	})
		.select({ _id: 1 })
		.lean();
	const at = deps.now();
	for (const row of rows) {
		await RawSource.updateOne(
			{ _id: row._id },
			{
				$set: {
					processed: true,
					triage: {
						type: "skip",
						skipReason: PRIVATE_REPO_SKIP,
						model: "rules",
						at,
					},
				},
			}
		);
	}
	return rows.length;
}
