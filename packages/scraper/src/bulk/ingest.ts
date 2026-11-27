import { readFile } from "node:fs/promises";
import { canonicalizeUrl, skipReasonForUrl } from "./canonical-url.ts";
import type { PipelineDeps } from "./deps.ts";
import {
	defaultSleep,
	fetchDiscordMessages,
	parseChannelIds,
} from "./discord-source.ts";
import { BULK_KINDS, startStageJob } from "./job.ts";
import {
	collectShares,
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

export type IngestSource = "discord" | "telegram" | "all";

export interface IngestOptions {
	/** Telegram channel name stored with export messages. */
	channel?: string;
	/** Telegram Desktop result.json export to read instead of the relay. */
	file?: string;
	jobId?: string;
	source: IngestSource;
}

export interface IngestResult {
	inserted: number;
	legacyFixed: number;
	legacyMerged: number;
	messages: number;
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
	const rows: LegacyRow[] = await deps.models.RawSource.find({
		kind: { $in: [...kinds] },
		mergedInto: { $exists: false },
	})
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

/** Stores the shares in `messages`; the core of ingest, no network. */
export async function ingestMessages(
	deps: PipelineDeps,
	messages: readonly SourceMessage[]
): Promise<IngestResult> {
	const kinds = [...new Set(messages.map((message) => message.kind))];
	const legacy = await reconcileLegacyRows(
		deps,
		kinds.length ? kinds : [...BULK_KINDS]
	);
	const shares = collectShares(messages);
	const counts = await upsertShares(deps, shares);
	return {
		messages: messages.length,
		urls: shares.length,
		legacyFixed: legacy.fixed,
		legacyMerged: legacy.merged,
		...counts,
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
		const result = await ingestMessages(deps, messages);
		deps.log(
			`ingest: ${result.messages} messages, ${result.urls} URLs, ${result.inserted} new, ${result.updated} updated, ${result.unchanged} unchanged, legacy ${result.legacyFixed} fixed and ${result.legacyMerged} merged`
		);
		await job.progress({ ...result, upserted: result.inserted });
		await job.finish();
		return result;
	} catch (error) {
		await job.fail(error);
		throw error;
	}
}
