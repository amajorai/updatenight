import { z } from "zod";
import { canonicalizeUrl } from "./canonical-url.ts";
import { errorText, type PipelineDeps, StageLimitError } from "./deps.ts";
import { recordFailure, startStageJob, waitingFor } from "./job.ts";
import { attachNewsImage } from "./news-images.ts";
import {
	buildNewsPrompt,
	hasReadableContext,
	NEWS_SYSTEM,
	type NewsDecision,
	type NewsInput,
	type NewsWrite,
	parseNewsAnswer,
	skipsPageFetch,
} from "./news-rules.ts";
import { chunk, runPool } from "./run-pool.ts";
import type { SharePayload } from "./shares.ts";
import {
	DEFAULT_CONCURRENCY,
	kindFilter,
	type StageOptions,
	type StageResult,
} from "./triage.ts";

const NEWS_BATCH = 5;
const NEWS_TIMEOUT_MS = 240_000;
const AnswerSchema = z.unknown();

// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
type Row = any;

function hostName(url: string): string {
	try {
		return new URL(url).hostname;
	} catch {
		return url;
	}
}

async function newsInputOf(
	deps: PipelineDeps,
	row: Row,
	id: string
): Promise<NewsInput> {
	const payload = (row.rawPayload ?? {}) as Partial<SharePayload>;
	const input: NewsInput = {
		id,
		url: row.url,
		channel: payload.channelName,
		sharedText: payload.text ?? row.rawText,
		embeds: payload.embeds,
		...(row.sourceDate ? { sharedAt: new Date(row.sourceDate) } : {}),
	};
	if (skipsPageFetch(row.url)) {
		return input;
	}
	const content = await deps.fetchContent(row.url);
	if (content.state !== "ok") {
		return input;
	}
	return {
		...input,
		pageTitle: content.meta.title,
		content: [content.meta.description, content.text]
			.filter(Boolean)
			.join("\n"),
	};
}

async function createNews(
	deps: PipelineDeps,
	row: Row,
	news: NewsWrite,
	now: Date
): Promise<string> {
	const payload = (row.rawPayload ?? {}) as Partial<SharePayload>;
	const created = await deps.models.News.create({
		...news,
		sourceName: news.sourceName || hostName(row.url),
		sourceUrl: row.url,
		postedAt: row.sourceDate ? new Date(row.sourceDate) : now,
		ingestedAt: now,
		status: "published",
		source: { kind: row.kind, ref: payload.messageId ?? row.ref },
		aiProcessed: true,
		aiModel: deps.ai.extractModel,
		aiProcessedAt: now,
	});
	deps.log(`news: "${news.title}" (${news.category}) from ${row.url}`);
	return String(created._id);
}

async function markSkipped(deps: PipelineDeps, row: Row, reason: string) {
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: {
				"triage.type": "skip",
				"triage.skipReason": reason,
				processed: true,
				attempts: 0,
			},
			$unset: { lastError: "" },
		}
	);
}

async function loadNewsIndex(deps: PipelineDeps): Promise<Map<string, string>> {
	const existing = await deps.models.News.find({})
		.select({ sourceUrl: 1 })
		.lean();
	const index = new Map<string, string>();
	for (const item of existing) {
		const key = canonicalizeUrl(String(item.sourceUrl ?? ""));
		if (key && !index.has(key)) {
			index.set(key, String(item._id));
		}
	}
	return index;
}

/**
 * Stage 4: writes a published News document for every row triaged news,
 * 4 to 6 items per Claude call.
 */
export async function runNews(
	deps: PipelineDeps,
	options: StageOptions = {}
): Promise<StageResult> {
	deps.ai.requireLogin();
	await deps.connect();
	const { RawSource } = deps.models;
	const started = Date.now();
	let query = RawSource.find({
		...waitingFor("news"),
		...kindFilter(options.kinds),
	}).sort({ sourceDate: 1, _id: 1 });
	if (options.limit) {
		query = query.limit(options.limit);
	}
	const rows: Row[] = await query.lean();
	const index = await loadNewsIndex(deps);
	const stats: StageResult = {
		items: rows.length,
		calls: 0,
		written: 0,
		linked: 0,
		skipped: 0,
		missing: 0,
		errors: 0,
		seconds: 0,
		callSeconds: 0,
	};
	const job = await startStageJob(
		deps,
		"news",
		"bulk",
		rows.length,
		options.jobId
	);

	const pending: Row[] = [];
	const seen = new Set<string>();
	for (const row of rows) {
		// The same URL shared on both Discord and Telegram: write it once,
		// the second row links to it on the next run.
		if (seen.has(row.url)) {
			stats.deferred = (stats.deferred ?? 0) + 1;
			continue;
		}
		seen.add(row.url);
		const existing = index.get(row.url);
		if (existing) {
			await RawSource.updateOne(
				{ _id: row._id },
				{ $set: { newsId: existing, processed: true, attempts: 0 } }
			);
			stats.linked++;
			continue;
		}
		pending.push(row);
	}
	const batchSize = Math.min(6, Math.max(4, options.batchSize ?? NEWS_BATCH));
	const batches = chunk(pending, batchSize);
	deps.log(
		`news: ${rows.length} items, ${stats.linked} already written, ${batches.length} calls`
	);

	const writeBatch = async (batch: Row[]) => {
		const inputs = await Promise.all(
			batch.map((row, i) => newsInputOf(deps, row, String(i + 1)))
		);
		const readable: Array<{ row: Row; input: NewsInput }> = [];
		for (const [i, row] of batch.entries()) {
			const input = inputs[i] as NewsInput;
			if (hasReadableContext(input)) {
				readable.push({ row, input });
			} else {
				await markSkipped(deps, row, "no readable text");
				stats.skipped++;
			}
		}
		if (readable.length === 0) {
			return;
		}
		const ids = readable.map(({ input }) => input.id);
		let answer: unknown;
		try {
			answer = await askNews(readable.map(({ input }) => input));
		} catch (error) {
			if (deps.ai.limitRetryAt(error)) {
				throw error;
			}
			stats.errors++;
			const message = errorText(error);
			deps.log(`news: batch failed: ${message}`);
			for (const { row } of readable) {
				await recordFailure(
					deps,
					row._id,
					row.attempts ?? 0,
					`news: ${message}`
				);
			}
			return;
		}
		await applyDecisions(readable, parseNewsAnswer(answer, ids));
		await job.progress(stats);
	};

	const askNews = async (inputs: NewsInput[]): Promise<unknown> => {
		const callStart = Date.now();
		stats.calls++;
		try {
			return (
				await deps.ai.queryObject(
					buildNewsPrompt(inputs),
					NEWS_SYSTEM,
					AnswerSchema,
					NEWS_TIMEOUT_MS,
					{ model: deps.ai.extractModel }
				)
			).object;
		} finally {
			stats.callSeconds += (Date.now() - callStart) / 1000;
		}
	};

	const applyDecisions = async (
		readable: Array<{ row: Row; input: NewsInput }>,
		decisions: Map<string, NewsDecision>
	) => {
		const now = deps.now();
		for (const { row, input } of readable) {
			const decision = decisions.get(input.id);
			if (!decision) {
				stats.missing++;
				await recordFailure(
					deps,
					row._id,
					row.attempts ?? 0,
					"news: no answer for this item"
				);
				continue;
			}
			if (decision.kind === "skip") {
				await markSkipped(deps, row, decision.reason);
				stats.skipped++;
				continue;
			}
			let newsId = index.get(row.url);
			let created = false;
			if (newsId) {
				stats.linked++;
			} else {
				newsId = await createNews(deps, row, decision.news, now);
				index.set(row.url, newsId);
				stats.written++;
				created = true;
			}
			await RawSource.updateOne(
				{ _id: row._id },
				{
					$set: { newsId, processed: true, attempts: 0 },
					$unset: { lastError: "" },
				}
			);
			if (created && deps.newsImages) {
				// Never throws: a news item without a picture is still written.
				await attachNewsImage(deps, deps.newsImages, {
					_id: newsId,
					sourceUrl: row.url,
				});
			}
		}
	};

	const safeBatch = async (batch: Row[]) => {
		try {
			await writeBatch(batch);
		} catch (error) {
			if (deps.ai.limitRetryAt(error)) {
				throw error;
			}
			stats.errors++;
			const message = errorText(error);
			deps.log(`news: batch failed: ${message}`);
			for (const row of batch) {
				await recordFailure(
					deps,
					row._id,
					row.attempts ?? 0,
					`news: ${message}`
				);
			}
		}
	};

	try {
		await runPool(
			batches,
			options.concurrency ?? DEFAULT_CONCURRENCY,
			safeBatch,
			(error) => deps.ai.limitRetryAt(error) !== null
		);
	} catch (error) {
		stats.seconds = (Date.now() - started) / 1000;
		const retryAt = deps.ai.limitRetryAt(error);
		await job.fail(error, retryAt ?? undefined);
		throw retryAt ? new StageLimitError("news", retryAt) : error;
	}
	stats.seconds = (Date.now() - started) / 1000;
	await job.progress(stats);
	await job.finish();
	return stats;
}
