/**
 * Stores the links of a whole Telegram channel from a Telegram Desktop
 * `result.json` export, for the posts older than the relay's window. The
 * same storing as `bun run bulk ingest --source telegram --file`, for a
 * server without a command line, plus a dry run. Links that are stored
 * already only get the older post as their first share, so the same export
 * can be sent again. No AI runs here: the links wait for the AI stages.
 */
import { z } from "zod";
import type { PipelineDeps } from "../bulk/deps.ts";
import { ingestMessages } from "../bulk/ingest.ts";
import { startStageJob } from "../bulk/job.ts";
import { collectShares } from "../bulk/shares.ts";
import { parseTelegramExport } from "../bulk/telegram-source.ts";

/** The channels the relay names, so both ways of reading use one name. */
export const TELEGRAM_BACKLOG_CHANNELS = ["news", "vault"] as const;
export type TelegramBacklogChannel = (typeof TELEGRAM_BACKLOG_CHANNELS)[number];

const MAX_MESSAGES = 20_000;

// Telegram writes null for a deleted author and changes small fields between
// versions: a field that does not fit is left out, not the whole export.
const optionalText = z.string().optional().catch(undefined);
const textEntity = z.object({
	href: optionalText,
	text: optionalText,
	type: optionalText,
});

export const telegramExportSchema = z.object({
	messages: z
		.array(
			z.object({
				date: optionalText,
				date_unixtime: optionalText,
				from: optionalText,
				id: z.number().optional().catch(undefined),
				link_preview: z
					.object({
						description: optionalText,
						site: optionalText,
						site_name: optionalText,
						title: optionalText,
						url: optionalText,
					})
					.optional()
					.catch(undefined),
				text: z
					.union([z.string(), z.array(z.union([z.string(), textEntity]))])
					.optional()
					.catch(undefined),
				text_entities: z.array(textEntity).optional().catch(undefined),
				type: optionalText,
			})
		)
		.min(1)
		.max(MAX_MESSAGES),
});

export type TelegramBacklog = z.infer<typeof telegramExportSchema>;

export interface TelegramBacklogOptions {
	channel: TelegramBacklogChannel;
	dryRun?: boolean;
}

export interface TelegramBacklogResult {
	/** Links stored for the first time, or that would be in a dry run. */
	inserted: number;
	/** The scrape job that records the counts; none in a dry run. */
	jobId?: string;
	/** Links that were stored already. */
	known: number;
	/** Posts in the export. */
	messages: number;
	/** Different links in those posts. */
	urls: number;
}

export async function ingestTelegramBacklog(
	deps: PipelineDeps,
	backlog: TelegramBacklog,
	options: TelegramBacklogOptions
): Promise<TelegramBacklogResult> {
	const messages = parseTelegramExport(backlog, options.channel);
	if (options.dryRun) {
		const urls = collectShares(messages).map((share) => share.url);
		const known: unknown[] = await deps.models.RawSource.distinct("url", {
			kind: "telegram",
			url: { $in: urls },
		});
		return {
			inserted: urls.length - known.length,
			known: known.length,
			messages: messages.length,
			urls: urls.length,
		};
	}
	const job = await startStageJob(deps, "ingest", "telegram", messages.length);
	try {
		// No posts would make the ingest tidy the rows of every other source.
		const stored =
			messages.length > 0 ? await ingestMessages(deps, messages) : undefined;
		if (stored) {
			await job.progress({ ...stored, upserted: stored.inserted });
		}
		await job.finish();
		return {
			inserted: stored?.inserted ?? 0,
			jobId: job.id,
			known: (stored?.updated ?? 0) + (stored?.unchanged ?? 0),
			messages: messages.length,
			urls: stored?.urls ?? 0,
		};
	} catch (error) {
		await job.fail(error);
		throw error;
	}
}
