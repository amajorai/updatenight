import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { z } from "zod";
import { canonicalizeUrl } from "./canonical-url.ts";
import type { SourceContent } from "./content.ts";
import type { PipelineDeps } from "./deps.ts";
import {
	markSkipped,
	recordBatchFailure,
	recordFailure,
	startStageJob,
	waitingFor,
} from "./job.ts";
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
import {
	addExtraSource,
	findSameStory,
	loadNewsIndex,
	newsUrlKey,
	rememberStory,
} from "./news-same-story.ts";
import { chunk } from "./run-pool.ts";
import type { SharePayload } from "./shares.ts";
import {
	askBatchModel,
	countStageError,
	DEFAULT_CONCURRENCY,
	loadWaitingRows,
	runTrackedStagePool,
	type StageOptions,
	type StageResult,
} from "./stage-run.ts";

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

/** What the model reads about a row, and the page when it was not read. */
interface NewsSource {
	failedPage?: SourceContent;
	input: NewsInput;
}

async function newsSourceOf(
	deps: PipelineDeps,
	row: Row,
	id: string
): Promise<NewsSource> {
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
		return { input };
	}
	const content = await deps.fetchContent(row.url);
	if (content.state !== "ok") {
		return { input, failedPage: content };
	}
	return {
		input: {
			...input,
			pageTitle: content.meta.title,
			content: [content.meta.description, content.text]
				.filter(Boolean)
				.join("\n"),
		},
	};
}

/**
 * Closes a row with nothing to read. A page that could not be read this time
 * keeps its row, as in extract: a limit that lifts by itself costs nothing,
 * any other failure one of its attempts.
 */
async function handleUnreadable(
	deps: PipelineDeps,
	stats: StageResult,
	row: Row,
	page?: SourceContent
): Promise<void> {
	if (page?.retryLater) {
		stats.deferred = (stats.deferred ?? 0) + 1;
		deps.log(`news: put off ${row.url}: ${page.error ?? "retry later"}`);
		return;
	}
	if (page?.state === "unreadable") {
		stats.errors++;
		const reason = `page unreadable and no shared context (${page.error ?? "unknown"})`;
		deps.log(`news: failed ${row.url}: ${reason}`);
		await recordFailure(deps, row, `news: ${reason}`);
		return;
	}
	await markSkipped(deps, row, "no readable text");
	stats.skipped++;
}

/**
 * Writes the story of `row` once per canonical URL. When another run wrote
 * the same URL first, the unique sourceKey refuses this write and the row
 * links to that story instead.
 */
async function createNews(
	deps: PipelineDeps,
	row: Row,
	news: NewsWrite,
	now: Date
): Promise<{ created: boolean; id: string }> {
	const { News } = deps.models;
	const sourceKey = canonicalizeUrl(row.url) ?? row.url;
	try {
		return { created: true, id: await insertNews(deps, row, news, now) };
	} catch (error) {
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		const existing = await News.findOne({ sourceKey }).lean();
		if (!existing) {
			throw error;
		}
		return { created: false, id: String(existing._id) };
	}
}

async function insertNews(
	deps: PipelineDeps,
	row: Row,
	news: NewsWrite,
	now: Date
): Promise<string> {
	const payload = (row.rawPayload ?? {}) as Partial<SharePayload>;
	const sourceName = news.sourceName || hostName(row.url);
	// Never throws: a story whose outlet is not found is still written.
	const brandId = await deps.outlets?.brandIdFor(row.url, sourceName);
	const created = await deps.models.News.create({
		...news,
		sourceName,
		sourceUrl: row.url,
		...(brandId ? { brandId } : {}),
		sourceKey: canonicalizeUrl(row.url) ?? row.url,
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
	const rows: Row[] = await loadWaitingRows(deps, waitingFor("news"), options);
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
		const key = newsUrlKey(row.url);
		if (seen.has(key)) {
			stats.deferred = (stats.deferred ?? 0) + 1;
			continue;
		}
		seen.add(key);
		const existing = index.byUrl.get(key);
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
		const sources = await Promise.all(
			batch.map((row, i) => newsSourceOf(deps, row, String(i + 1)))
		);
		const readable: Array<{ row: Row; input: NewsInput }> = [];
		for (const [i, row] of batch.entries()) {
			const { input, failedPage } = sources[i] as NewsSource;
			if (hasReadableContext(input)) {
				readable.push({ row, input });
			} else {
				await handleUnreadable(deps, stats, row, failedPage);
			}
		}
		if (readable.length === 0) {
			return;
		}
		const ids = readable.map(({ input }) => input.id);
		const asked = await askBatchModel(
			deps,
			stats,
			"news",
			readable.map(({ row }) => row),
			{
				model: deps.ai.extractModel,
				prompt: buildNewsPrompt(readable.map(({ input }) => input)),
				schema: AnswerSchema,
				system: NEWS_SYSTEM,
				timeoutMs: NEWS_TIMEOUT_MS,
			}
		);
		if (!asked) {
			return;
		}
		await applyDecisions(readable, parseNewsAnswer(asked.answer, ids));
		await job.progress(stats);
	};

	// The story a row belongs to: the one at its address, the same story from
	// another outlet (this row is then listed there), or a new one.
	const placeStory = async (
		row: Row,
		news: NewsWrite,
		now: Date
	): Promise<{ newsId: string; created: boolean }> => {
		const known = index.byUrl.get(newsUrlKey(row.url));
		if (known) {
			stats.linked++;
			return { newsId: known, created: false };
		}
		const story = {
			title: news.title,
			summary: news.summary,
			url: row.url,
			postedAt: row.sourceDate ? new Date(row.sourceDate) : now,
		};
		const sameStory = findSameStory(index, story);
		if (sameStory) {
			await addExtraSource(deps, sameStory, {
				url: row.url,
				name: news.sourceName || hostName(row.url),
				postedAt: story.postedAt,
			});
			index.byUrl.set(newsUrlKey(row.url), sameStory);
			stats.linked++;
			return { newsId: sameStory, created: false };
		}
		const written = await createNews(deps, row, news, now);
		rememberStory(index, written.id, story);
		stats[written.created ? "written" : "linked"]++;
		return { newsId: written.id, created: written.created };
	};

	// Batches run side by side. Stories are placed one after the other, so a
	// story is known before the next one looks for it.
	let lastPlaced: Promise<unknown> = Promise.resolve();
	const placeInTurn = (row: Row, news: NewsWrite, now: Date) => {
		const placed = lastPlaced.then(() => placeStory(row, news, now));
		lastPlaced = placed.catch(() => undefined);
		return placed;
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
				await recordFailure(deps, row, "news: no answer for this item");
				continue;
			}
			if (decision.kind === "skip") {
				await markSkipped(deps, row, decision.reason);
				stats.skipped++;
				continue;
			}
			const { newsId, created } = await placeInTurn(row, decision.news, now);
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
			await countStageError(deps, stats, error, () =>
				recordBatchFailure(deps, "news", batch, error)
			);
		}
	};

	await runTrackedStagePool({
		stage: "news",
		items: batches,
		concurrency: options.concurrency ?? DEFAULT_CONCURRENCY,
		work: safeBatch,
		limitRetryAt: deps.ai.limitRetryAt,
		job,
		started,
		stats,
	});
	return stats;
}
