import { z } from "zod";
import { errorText, type PipelineDeps, StageLimitError } from "./deps.ts";
import { recordFailure, startStageJob, WAITING_TRIAGE } from "./job.ts";
import { chunk, runPool } from "./run-pool.ts";
import type { ShareKind, SharePayload } from "./shares.ts";
import {
	buildTriagePrompt,
	parseTriageAnswer,
	TRIAGE_SYSTEM,
	type TriageInput,
} from "./triage-rules.ts";

export interface StageOptions {
	batchSize?: number;
	concurrency?: number;
	jobId?: string;
	kinds?: readonly ShareKind[];
	limit?: number;
}

export interface StageResult {
	calls: number;
	errors: number;
	items: number;
	seconds: number;
	[key: string]: number;
}

export const DEFAULT_CONCURRENCY = 8;
const TRIAGE_BATCH = 12;
const TRIAGE_TIMEOUT_MS = 180_000;
const AnswerSchema = z.unknown();

// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
type Row = any;

export function kindFilter(kinds?: readonly ShareKind[]) {
	return kinds?.length ? { kind: { $in: [...kinds] } } : {};
}

export function triageInputOf(row: Row, id: string): TriageInput {
	const payload = (row.rawPayload ?? {}) as Partial<SharePayload>;
	return {
		id,
		url: row.url,
		channel: payload.channelName,
		date: row.sourceDate ? new Date(row.sourceDate) : undefined,
		text: payload.text ?? row.rawText,
		embeds: payload.embeds,
	};
}

/**
 * Stage 2: sorts untriaged rows into catalog, news or skip, 10 to 15 per
 * Claude call on the cheap model. Rows without an answer stay untriaged.
 */
export async function runTriage(
	deps: PipelineDeps,
	options: StageOptions = {}
): Promise<StageResult> {
	deps.ai.requireLogin();
	await deps.connect();
	const { RawSource } = deps.models;
	const started = Date.now();
	let query = RawSource.find({
		...WAITING_TRIAGE,
		...kindFilter(options.kinds),
	})
		.sort({ sourceDate: 1, _id: 1 })
		.select({ url: 1, rawText: 1, rawPayload: 1, sourceDate: 1, attempts: 1 });
	if (options.limit) {
		query = query.limit(options.limit);
	}
	const rows: Row[] = await query.lean();
	const stats: StageResult = {
		items: rows.length,
		calls: 0,
		triaged: 0,
		catalog: 0,
		news: 0,
		skip: 0,
		missing: 0,
		errors: 0,
		seconds: 0,
		callSeconds: 0,
	};
	const job = await startStageJob(
		deps,
		"triage",
		"bulk",
		rows.length,
		options.jobId
	);
	const batchSize = Math.min(
		15,
		Math.max(10, options.batchSize ?? TRIAGE_BATCH)
	);
	const batches = chunk(rows, batchSize);
	deps.log(`triage: ${rows.length} items in ${batches.length} calls`);

	const askTriage = async (prompt: string): Promise<unknown> => {
		const callStart = Date.now();
		stats.calls++;
		try {
			return (
				await deps.ai.queryObject(
					prompt,
					TRIAGE_SYSTEM,
					AnswerSchema,
					TRIAGE_TIMEOUT_MS,
					{ model: deps.ai.triageModel }
				)
			).object;
		} finally {
			stats.callSeconds += (Date.now() - callStart) / 1000;
		}
	};

	const triageBatch = async (batch: Row[]) => {
		const ids = batch.map((_row, index) => String(index + 1));
		const prompt = buildTriagePrompt(
			batch.map((row, index) => triageInputOf(row, ids[index] ?? "")),
			deps.now()
		);
		let answer: unknown;
		try {
			answer = await askTriage(prompt);
		} catch (error) {
			if (deps.ai.limitRetryAt(error)) {
				throw error;
			}
			stats.errors++;
			const message = errorText(error);
			deps.log(`triage: batch failed: ${message}`);
			for (const row of batch) {
				await recordFailure(
					deps,
					row._id,
					row.attempts ?? 0,
					`triage: ${message}`
				);
			}
			return;
		}
		const decisions = parseTriageAnswer(answer, ids);
		const at = deps.now();
		for (const [index, row] of batch.entries()) {
			const decision = decisions.get(ids[index] ?? "");
			if (!decision) {
				stats.missing++;
				await recordFailure(
					deps,
					row._id,
					row.attempts ?? 0,
					"triage: no answer for this item"
				);
				continue;
			}
			await RawSource.updateOne(
				{ _id: row._id, triage: { $exists: false } },
				{
					$set: {
						triage: { ...decision, model: deps.ai.triageModel, at },
						attempts: 0,
						...(decision.type === "skip" ? { processed: true } : {}),
					},
					$unset: { lastError: "" },
				}
			);
			stats.triaged++;
			stats[decision.type] = (stats[decision.type] ?? 0) + 1;
		}
		await job.progress(stats);
		deps.log(
			`triage: ${stats.triaged}/${rows.length} (catalog ${stats.catalog}, news ${stats.news}, skip ${stats.skip}, missing ${stats.missing})`
		);
	};

	try {
		await runPool(
			batches,
			options.concurrency ?? DEFAULT_CONCURRENCY,
			triageBatch,
			(error) => deps.ai.limitRetryAt(error) !== null
		);
	} catch (error) {
		stats.seconds = (Date.now() - started) / 1000;
		const retryAt = deps.ai.limitRetryAt(error);
		await job.fail(error, retryAt ?? undefined);
		throw retryAt ? new StageLimitError("triage", retryAt) : error;
	}
	stats.seconds = (Date.now() - started) / 1000;
	await job.progress(stats);
	await job.finish();
	return stats;
}
