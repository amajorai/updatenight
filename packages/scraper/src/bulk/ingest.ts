import { readFile } from "node:fs/promises";
import { canonicalizeUrl, skipReasonForUrl } from "./canonical-url.ts";
import type { PipelineDeps } from "./deps.ts";
import {
	defaultSleep,
	fetchDiscordMessages,
	parseChannelIds,
} from "./discord-source.ts";
import { loadEntryIndex } from "./extract.ts";
import {
	fetchStarredItems,
	filterStarShares,
	type ParsedStars,
	parseStarredItems,
	resolveStarsUser,
	type StarSkipCounts,
} from "./github-stars-source.ts";
import { BULK_KINDS, bulkRowFilter, startStageJob } from "./job.ts";
import {
	collectShares,
	GITHUB_STARS_CHANNEL,
	mergePayload,
	type ShareKind,
	type SharePayload,
	type SourceMessage,
	type UrlShare,
} from "./shares.ts";
import {
	parseTelegramExport,
	relayPostsToSources,
	type TelegramExport,
} from "./telegram-source.ts";

/**
 * "all" reads Discord and Telegram, plus the GitHub stars when a user is
 * set; a machine without GITHUB_USERNAME still runs the chat sources.
 */
export type IngestSource = "discord" | "telegram" | "github" | "all";

export interface IngestOptions {
	/** Telegram channel name stored with export messages. */
	channel?: string;
	/** Telegram Desktop result.json export to read instead of the relay. */
	file?: string;
	jobId?: string;
	source: IngestSource;
	/** GitHub login whose stars to read; defaults to GITHUB_USERNAME. */
	user?: string;
}

export interface IngestResult extends StarSkipCounts {
	inserted: number;
	legacyFixed: number;
	legacyMerged: number;
	messages: number;
	/** Archived starred repos, left out before they became messages. */
	skippedArchived: number;
	unchanged: number;
	updated: number;
	urls: number;
}

const DUPLICATE_KEY = 11_000;

function isDuplicateKey(error: unknown): boolean {
	return (error as { code?: number } | null)?.code === DUPLICATE_KEY;
}

function sameJson(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

type UpsertOutcome = "inserted" | "updated" | "unchanged";

async function upsertShare(
	deps: PipelineDeps,
	share: UrlShare
): Promise<UpsertOutcome> {
	const { RawSource } = deps.models;
	for (let attempt = 0; ; attempt++) {
		const existing = await RawSource.findOne({
			kind: share.kind,
			url: share.url,
		}).lean();
		if (existing) {
			// A github row of the old one-at-a-time import is not ours to change.
			if (
				share.kind === "github" &&
				existing.rawPayload?.channelName !== GITHUB_STARS_CHANNEL
			) {
				return "unchanged";
			}
			return await updateShare(deps, existing, share);
		}
		try {
			await RawSource.create({
				kind: share.kind,
				url: share.url,
				ref: share.payload.messageId,
				rawText: share.payload.text,
				rawPayload: share.payload,
				processed: false,
				sourceDate: share.sourceDate,
			});
			return "inserted";
		} catch (error) {
			// A concurrent insert of the same URL: read it back once.
			if (!isDuplicateKey(error) || attempt > 0) {
				throw error;
			}
		}
	}
}

async function updateShare(
	deps: PipelineDeps,
	// biome-ignore lint/suspicious/noExplicitAny: lean mongoose row
	existing: any,
	share: UrlShare
): Promise<UpsertOutcome> {
	const storedDate = existing.sourceDate
		? new Date(existing.sourceDate)
		: undefined;
	const merged = mergePayload(
		existing.rawPayload as Partial<SharePayload> | undefined,
		storedDate,
		share
	);
	if (
		sameJson(merged.payload, existing.rawPayload) &&
		storedDate?.getTime() === merged.sourceDate.getTime()
	) {
		return "unchanged";
	}
	await deps.models.RawSource.updateOne(
		{ _id: existing._id },
		{
			$set: {
				rawPayload: merged.payload,
				sourceDate: merged.sourceDate,
				ref: merged.payload.messageId,
				...(existing.rawText ? {} : { rawText: merged.payload.text }),
			},
		}
	);
	return "updated";
}

/**
 * Upserts one RawSource per (kind, canonical URL). Existing rows keep the
 * earliest share as context; message ids are unioned, so a rerun changes
 * nothing.
 */
export async function upsertShares(
	deps: PipelineDeps,
	shares: readonly UrlShare[]
): Promise<Pick<IngestResult, "inserted" | "updated" | "unchanged">> {
	const counts = { inserted: 0, updated: 0, unchanged: 0 };
	for (const share of shares) {
		counts[await upsertShare(deps, share)]++;
	}
	return counts;
}

interface LegacyRow {
	_id: unknown;
	entryId?: unknown;
	kind: string;
	newsId?: unknown;
	processed?: boolean;
	sourceDate?: Date;
	triage?: unknown;
	url?: unknown;
}

/** Marks a legacy twin as merged into the canonical row, keeping the earliest date. */
async function mergeIntoTwin(
	deps: PipelineDeps,
	row: LegacyRow,
	twin: LegacyRow
): Promise<void> {
	const { RawSource } = deps.models;
	const twinDate = twin.sourceDate ? new Date(twin.sourceDate) : null;
	const rowDate = row.sourceDate ? new Date(row.sourceDate) : null;
	if (rowDate && (!twinDate || rowDate < twinDate)) {
		await RawSource.updateOne(
			{ _id: twin._id },
			{ $set: { sourceDate: rowDate } }
		);
	}
	await RawSource.updateOne(
		{ _id: row._id },
		{ $set: { mergedInto: twin._id, processed: true } }
	);
}

async function reconcileRow(
	deps: PipelineDeps,
	row: LegacyRow,
	now: Date
): Promise<"fixed" | "merged" | null> {
	const { RawSource } = deps.models;
	const url = typeof row.url === "string" ? row.url : "";
	const canonical = canonicalizeUrl(url);
	const reason = canonical ? skipReasonForUrl(canonical) : "invalid url";
	if (reason) {
		if (row.triage) {
			return null;
		}
		await RawSource.updateOne(
			{ _id: row._id },
			{
				$set: {
					triage: { type: "skip", skipReason: reason, model: "rules", at: now },
					processed: true,
				},
			}
		);
		return "fixed";
	}
	const reopen =
		row.processed === true && !row.triage && !row.entryId && !row.newsId;
	if (canonical && canonical !== url) {
		const twin = await RawSource.findOne({
			kind: row.kind,
			url: canonical,
			_id: { $ne: row._id },
		}).lean();
		if (twin) {
			await mergeIntoTwin(deps, row, twin);
			return "merged";
		}
		await RawSource.updateOne(
			{ _id: row._id },
			{ $set: { url: canonical, ...(reopen ? { processed: false } : {}) } }
		);
		return "fixed";
	}
	if (!reopen) {
		return null;
	}
	await RawSource.updateOne({ _id: row._id }, { $set: { processed: false } });
	return "fixed";
}

/**
 * Brings rows from older runs in line: canonical URL, rule-based skips,
 * merging into a canonical twin (marked with mergedInto, never deleted),
 * and reopening rows the old bare-draft path closed without classifying.
 */
export async function reconcileLegacyRows(
	deps: PipelineDeps,
	kinds: readonly ShareKind[]
): Promise<{ fixed: number; merged: number }> {
	const rows: LegacyRow[] = await deps.models.RawSource.find(
		bulkRowFilter(kinds)
	)
		.select({
			kind: 1,
			url: 1,
			processed: 1,
			triage: 1,
			entryId: 1,
			newsId: 1,
			sourceDate: 1,
		})
		.lean();
	const counts = { fixed: 0, merged: 0 };
	const now = deps.now();
	for (const row of rows) {
		const outcome = await reconcileRow(deps, row, now);
		if (outcome) {
			counts[outcome]++;
		}
	}
	return counts;
}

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

/**
 * Leaves out the stars the chat scrape already handled: a live Discord or
 * Telegram row for the URL, a catalog entry, or a row of the old GitHub
 * import. Stars that already have a star row pass, so a rerun changes
 * nothing.
 */
async function skipHandledStars(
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
	const [starUrls, chatUrls, legacyUrls, entries] = await Promise.all([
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
		distinctUrls(
			deps,
			{
				kind: "github",
				"rawPayload.channelName": { $ne: GITHUB_STARS_CHANNEL },
			},
			urls
		),
		loadEntryIndex(deps),
	]);
	const filtered = filterStarShares(stars, {
		starUrls,
		chatUrls,
		legacyUrls,
		entries,
	});
	return { counts: filtered.counts, kept: [...others, ...filtered.kept] };
}

/** Stores the shares in `messages`; the core of ingest, no network. */
export async function ingestMessages(
	deps: PipelineDeps,
	messages: readonly SourceMessage[],
	options: { skippedArchived?: number } = {}
): Promise<IngestResult> {
	const kinds = [...new Set(messages.map((message) => message.kind))];
	const legacy = await reconcileLegacyRows(
		deps,
		kinds.length ? kinds : [...BULK_KINDS]
	);
	const shares = collectShares(messages);
	const { counts: skipped, kept } = await skipHandledStars(deps, shares);
	const counts = await upsertShares(deps, kept);
	return {
		messages: messages.length,
		urls: shares.length,
		legacyFixed: legacy.fixed,
		legacyMerged: legacy.merged,
		...counts,
		skippedArchived: options.skippedArchived ?? 0,
		...skipped,
	};
}

export async function loadDiscordMessages(
	log: (line: string) => void,
	channelIds?: readonly string[]
): Promise<SourceMessage[]> {
	const { env } = await import("@updatenight/env/server");
	const token = env.DISCORD_BOT_TOKEN;
	if (!token) {
		throw new Error("DISCORD_BOT_TOKEN not set");
	}
	const channels = channelIds ?? parseChannelIds(env.DISCORD_CHANNELS);
	if (channels.length === 0) {
		throw new Error("DISCORD_CHANNELS not set");
	}
	return fetchDiscordMessages(
		channels,
		{ token, fetch: (url, init) => fetch(url, init), sleep: defaultSleep },
		log
	);
}

export async function loadTelegramMessages(
	options: Pick<IngestOptions, "file" | "channel">
): Promise<SourceMessage[]> {
	if (options.file) {
		const data = JSON.parse(
			await readFile(options.file, "utf8")
		) as TelegramExport;
		return parseTelegramExport(data, options.channel);
	}
	const { fetchTelegramPosts } = await import("../adapters/telegram.ts");
	return relayPostsToSources(await fetchTelegramPosts());
}

/** The public stars of `user` (default GITHUB_USERNAME) as source messages. */
export async function loadGithubStarMessages(
	log: (line: string) => void,
	user?: string
): Promise<ParsedStars> {
	const { env } = await import("@updatenight/env/server");
	const login = resolveStarsUser(user, env.GITHUB_USERNAME);
	const items = await fetchStarredItems(
		login,
		{ token: env.GITHUB_TOKEN, fetch: (url, init) => fetch(url, init) },
		log
	);
	return parseStarredItems(items);
}

/** Whether "all" should read stars: only when a user is given or set. */
async function starsUserSet(user?: string): Promise<boolean> {
	if (user) {
		return true;
	}
	const { env } = await import("@updatenight/env/server");
	return Boolean(env.GITHUB_USERNAME?.trim());
}

/** Stage 1: fetch the history and store every shared URL. No AI. */
export async function runIngest(
	deps: PipelineDeps,
	options: IngestOptions
): Promise<IngestResult> {
	await deps.connect();
	const job = await startStageJob(
		deps,
		"ingest",
		options.source === "all" ? "discord" : options.source,
		0,
		options.jobId
	);
	try {
		const messages: SourceMessage[] = [];
		if (options.source === "discord" || options.source === "all") {
			messages.push(...(await loadDiscordMessages(deps.log)));
		}
		if (options.source === "telegram" || options.source === "all") {
			const telegram = await loadTelegramMessages(options);
			deps.log(`telegram: ${telegram.length} messages`);
			messages.push(...telegram);
		}
		let skippedArchived = 0;
		if (
			options.source === "github" ||
			(options.source === "all" && (await starsUserSet(options.user)))
		) {
			const stars = await loadGithubStarMessages(deps.log, options.user);
			skippedArchived = stars.archived;
			messages.push(...stars.messages);
		} else if (options.source === "all") {
			deps.log("github: skipped, no user set (GITHUB_USERNAME or --user)");
		}
		const result = await ingestMessages(deps, messages, { skippedArchived });
		deps.log(
			`ingest: ${result.messages} messages, ${result.urls} URLs, ${result.inserted} new, ${result.updated} updated, ${result.unchanged} unchanged, legacy ${result.legacyFixed} fixed and ${result.legacyMerged} merged; skipped ${result.skippedArchived} archived, ${result.skippedShared} already shared, ${result.skippedCatalog} already in the catalog, ${result.skippedLegacy} from the old GitHub import`
		);
		await job.progress({ ...result, upserted: result.inserted });
		await job.finish();
		return result;
	} catch (error) {
		await job.fail(error);
		throw error;
	}
}
