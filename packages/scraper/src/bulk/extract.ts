import type { SourceContent } from "./content.ts";
import { coverNewEntry } from "./covers.ts";
import { errorText, type PipelineDeps, StageLimitError } from "./deps.ts";
import { EntryIndex } from "./entry-index.ts";
import {
	buildEntryFields,
	type ExtractAnswer,
	ExtractAnswerSchema,
	type Row,
} from "./extract-entry.ts";
import { buildExtractPrompt, extractSystemPrompt } from "./extract-rules.ts";
import {
	createEntry,
	linkEntry,
	markExtracted,
	markSkipped,
	moveToNews,
	notifyWritten,
	upgradeEntry,
} from "./extract-writes.ts";
import { recordFailure, startStageJob, waitingFor } from "./job.ts";
import { runPool } from "./run-pool.ts";
import type { SharePayload } from "./shares.ts";
import {
	DEFAULT_CONCURRENCY,
	kindFilter,
	type StageOptions,
	type StageResult,
} from "./triage.ts";
import type { TriageKind } from "./triage-rules.ts";

export {
	type BuiltEntry,
	buildEntryFields,
	type ExtractAnswer,
	ExtractAnswerSchema,
} from "./extract-entry.ts";

const EXTRACT_TIMEOUT_MS = 240_000;
const MIN_CONTEXT_CHARS = 20;
const URL_TEXT_RE = /https?:\/\/\S+/g;

function hasSharedContext(row: Row): boolean {
	const payload = (row.rawPayload ?? {}) as Partial<SharePayload>;
	if (payload.embeds?.some((embed) => embed.title || embed.description)) {
		return true;
	}
	const message = (payload.text ?? row.rawText ?? "")
		.replace(URL_TEXT_RE, "")
		.trim();
	return message.length >= MIN_CONTEXT_CHARS;
}

export async function loadEntryIndex(deps: PipelineDeps): Promise<EntryIndex> {
	const entries = await deps.models.Entry.find({})
		.select({
			homepageUrl: 1,
			repoUrl: 1,
			aiProcessed: 1,
			status: 1,
			source: 1,
		})
		.lean();
	return EntryIndex.fromEntries(entries);
}

/**
 * Stage 3: one Claude call per catalog item on the stronger model, writing
 * a complete Entry, or linking the row to an entry that already exists.
 */
export async function runExtract(
	deps: PipelineDeps,
	options: StageOptions = {}
): Promise<StageResult> {
	deps.ai.requireLogin();
	await deps.connect();
	const { RawSource } = deps.models;
	const started = Date.now();
	let query = RawSource.find({
		...waitingFor("catalog"),
		...kindFilter(options.kinds),
	}).sort({ sourceDate: 1, _id: 1 });
	if (options.limit) {
		query = query.limit(options.limit);
	}
	const rows: Row[] = await query.lean();
	const index = await loadEntryIndex(deps);
	const stats: StageResult = {
		items: rows.length,
		calls: 0,
		written: 0,
		published: 0,
		drafts: 0,
		upgraded: 0,
		linked: 0,
		dead: 0,
		toNews: 0,
		kindCorrected: 0,
		deferred: 0,
		errors: 0,
		seconds: 0,
		callSeconds: 0,
	};
	const job = await startStageJob(
		deps,
		"extract",
		"bulk",
		rows.length,
		options.jobId
	);
	deps.log(`extract: ${rows.length} items`);

	const extractOne = async (row: Row) => {
		try {
			await extractItem(row);
		} catch (error) {
			if (deps.ai.limitRetryAt(error)) {
				throw error;
			}
			stats.errors++;
			const message = errorText(error);
			deps.log(`extract: failed ${row.url}: ${message}`);
			await recordFailure(
				deps,
				row._id,
				row.attempts ?? 0,
				`extract: ${message}`
			);
		}
	};

	const askModel = async (
		row: Row,
		content: SourceContent,
		triageKind: TriageKind
	): Promise<ExtractAnswer> => {
		const payload = (row.rawPayload ?? {}) as Partial<SharePayload>;
		const prompt = buildExtractPrompt({
			url: row.url,
			kindHint: triageKind,
			channel: payload.channelName,
			sharedText: payload.text ?? row.rawText,
			embeds: payload.embeds,
			content: content.text,
			pageUnreadable: content.state !== "ok",
		});
		const callStart = Date.now();
		stats.calls++;
		try {
			return (
				await deps.ai.queryObject(
					prompt,
					extractSystemPrompt(),
					ExtractAnswerSchema,
					EXTRACT_TIMEOUT_MS,
					{ model: deps.ai.extractModel }
				)
			).object;
		} finally {
			stats.callSeconds += (Date.now() - callStart) / 1000;
		}
	};

	// The model saw no product. Trust that only when it read the page: an
	// unreadable page (bot wall, timeout) is retried, never filed as dead.
	const handleDeadVerdict = async (row: Row, content: SourceContent) => {
		if (content.state !== "ok") {
			throw new Error(
				`page unreadable (${content.error ?? "unknown"}) and the shared context does not say what the product is`
			);
		}
		await markSkipped(deps, row, "dead link");
		stats.dead++;
	};

	const applyAnswer = async (
		row: Row,
		answer: ExtractAnswer,
		content: SourceContent,
		triageKind: TriageKind,
		knownUrls: Array<string | undefined>
	) => {
		if (answer.verdict === "dead") {
			await handleDeadVerdict(row, content);
			return;
		}
		if (answer.verdict === "news") {
			await moveToNews(deps, row);
			stats.toNews++;
			return;
		}
		const built = await buildEntryFields(
			deps,
			row,
			answer,
			content,
			triageKind
		);
		if (!built) {
			throw new Error("extract: answer had no product name");
		}
		if (built.fields.kind !== triageKind) {
			stats.kindCorrected++;
			deps.log(
				`extract: kind ${triageKind} -> ${String(built.fields.kind)} for ${row.url}: ${answer.kindCorrection ?? "no reason given"}`
			);
		}
		const match = index.find([built.homepageUrl, built.repoUrl, ...knownUrls]);
		if (match && !match.upgradable) {
			await linkEntry(deps, row, match.id);
			stats.linked++;
			return;
		}
		let entryId: string;
		if (match?.upgradable) {
			await upgradeEntry(deps, match.id, built.fields);
			entryId = match.id;
			stats.upgraded++;
		} else {
			const created = await createEntry(deps, built.fields);
			entryId = String(created._id);
		}
		index.add({
			_id: entryId,
			aiProcessed: true,
			homepageUrl: built.homepageUrl,
			repoUrl: built.repoUrl,
		});
		await markExtracted(deps, row, entryId, {
			kind: String(built.fields.kind),
			correction:
				built.fields.kind === triageKind
					? undefined
					: (answer.kindCorrection ?? "corrected by extract"),
		});
		stats.written++;
		const statusKey =
			built.fields.status === "published" ? "published" : "drafts";
		stats[statusKey] = (stats[statusKey] ?? 0) + 1;
		deps.log(
			`extract: ${String(built.fields.status)} ${String(built.fields.kind)} "${String(built.fields.name)}" [${(built.fields.categories as string[]).join(", ")}] from ${row.url}`
		);
		await notifyWritten(deps, entryId, built.fields);
		await coverNewEntry(deps, entryId);
	};

	const extractItem = async (row: Row) => {
		const triageKind = (row.triage?.kind ?? "tool") as TriageKind;
		const before = index.find([row.url]);
		if (before && !before.upgradable) {
			await linkEntry(deps, row, before.id);
			stats.linked++;
			return;
		}
		const content = await deps.fetchContent(row.url);
		if (content.state === "dead") {
			await markSkipped(deps, row, "dead link");
			stats.dead++;
			return;
		}
		const knownUrls = [
			row.url,
			content.url,
			content.github?.htmlUrl,
			content.github?.homepage,
		];
		const known = index.find(knownUrls);
		if (known && !known.upgradable) {
			await linkEntry(deps, row, known.id);
			stats.linked++;
			return;
		}
		if (content.state === "unreadable" && !hasSharedContext(row)) {
			stats.errors++;
			await recordFailure(
				deps,
				row._id,
				row.attempts ?? 0,
				`extract: page unreadable and no shared context (${content.error ?? "unknown"})`
			);
			return;
		}
		if (!index.reserve(knownUrls)) {
			stats.deferred++;
			return;
		}
		try {
			const answer = await askModel(row, content, triageKind);
			await applyAnswer(row, answer, content, triageKind, knownUrls);
		} finally {
			index.release(knownUrls);
			await job.progress(stats);
		}
	};

	try {
		await runPool(
			rows,
			options.concurrency ?? DEFAULT_CONCURRENCY,
			extractOne,
			(error) => deps.ai.limitRetryAt(error) !== null
		);
	} catch (error) {
		stats.seconds = (Date.now() - started) / 1000;
		const retryAt = deps.ai.limitRetryAt(error);
		await job.fail(error, retryAt ?? undefined);
		throw retryAt ? new StageLimitError("extract", retryAt) : error;
	} finally {
		// The screenshot browser of new covers, when one was started.
		await deps.covers?.close().catch(() => undefined);
	}
	stats.seconds = (Date.now() - started) / 1000;
	await job.progress(stats);
	await job.finish();
	return stats;
}
