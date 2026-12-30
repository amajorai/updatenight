import { errorText } from "../error-text.ts";
import type { SourceContent } from "./content.ts";
import { coverNewEntry } from "./covers.ts";
import type { PipelineDeps } from "./deps.ts";
import { EntryIndex } from "./entry-index.ts";
import { attachEntryMedia } from "./entry-media.ts";
import {
	type BuiltEntry,
	buildEntryFields,
	type ExtractAnswer,
	ExtractAnswerSchema,
	NO_PRODUCT_NAME,
	type Row,
} from "./extract-entry.ts";
import { buildExtractPrompt, extractSystemPrompt } from "./extract-rules.ts";
import {
	createEntry,
	linkEntry,
	markExtracted,
	moveToNews,
	notifyWritten,
	upgradeEntry,
} from "./extract-writes.ts";
import {
	markSkipped,
	recordFailure,
	startStageJob,
	waitingFor,
} from "./job.ts";
import type { SharePayload } from "./shares.ts";
import {
	askStageModel,
	countStageError,
	DEFAULT_CONCURRENCY,
	loadWaitingRows,
	runStagePool,
	type StageOptions,
	type StageResult,
} from "./stage-run.ts";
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
	const started = Date.now();
	const rows: Row[] = await loadWaitingRows(
		deps,
		waitingFor("catalog"),
		options
	);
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
			await countStageError(deps, stats, error, () => {
				const message = errorText(error);
				deps.log(`extract: failed ${row.url}: ${message}`);
				return recordFailure(deps, row, `extract: ${message}`);
			});
		}
	};

	const askModel = (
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
		return askStageModel(deps, stats, {
			model: deps.ai.extractModel,
			prompt,
			schema: ExtractAnswerSchema,
			system: extractSystemPrompt(),
			timeoutMs: EXTRACT_TIMEOUT_MS,
		});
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

	// The entry the answer goes to: an upgraded old one or a new one. Null when
	// the product is in the directory under another address or spelling of
	// its name: the row is then linked to that entry.
	const upgradeOrCreate = async (
		row: Row,
		built: BuiltEntry,
		match: ReturnType<EntryIndex["find"]>
	): Promise<string | null> => {
		if (match?.upgradable) {
			await upgradeEntry(deps, match.id, built.fields);
			stats.upgraded++;
			return match.id;
		}
		const same = await deps.findDuplicateEntry?.(built.fields);
		if (same) {
			await linkEntry(deps, row, String(same._id));
			index.add({
				_id: String(same._id),
				aiProcessed: true,
				homepageUrl: built.homepageUrl,
				repoUrl: built.repoUrl,
			});
			stats.linked++;
			return null;
		}
		const created = await createEntry(deps, built.fields);
		return String(created._id);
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
			throw new Error(NO_PRODUCT_NAME);
		}
		if (built.fields.kind !== triageKind) {
			stats.kindCorrected++;
			deps.log(
				`extract: kind ${triageKind} -> ${String(built.fields.kind)} for ${row.url}: ${answer.kindCorrection ?? "no reason given"}`
			);
		}
		const match = index.find(
			[built.homepageUrl, built.repoUrl, ...knownUrls],
			content.github?.htmlUrl
		);
		if (match && !match.upgradable) {
			await linkEntry(deps, row, match.id);
			stats.linked++;
			return;
		}
		const entryId = await upgradeOrCreate(row, built, match);
		if (!entryId) {
			return;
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
		await attachEntryMedia(deps, entryId);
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
		if (content.retryLater) {
			// A limit that lifts by itself: the next run reads it, no attempt.
			stats.deferred++;
			deps.log(
				`extract: put off ${row.url}: ${content.error ?? "retry later"}`
			);
			return;
		}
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
		const known = index.find(knownUrls, content.github?.htmlUrl);
		if (known && !known.upgradable) {
			await linkEntry(deps, row, known.id);
			stats.linked++;
			return;
		}
		if (content.state === "unreadable" && !hasSharedContext(row)) {
			stats.errors++;
			const reason = `page unreadable and no shared context (${content.error ?? "unknown"})`;
			deps.log(`extract: failed ${row.url}: ${reason}`);
			await recordFailure(deps, row, `extract: ${reason}`);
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
		await runStagePool({
			stage: "extract",
			items: rows,
			concurrency: options.concurrency ?? DEFAULT_CONCURRENCY,
			work: extractOne,
			limitRetryAt: deps.ai.limitRetryAt,
			onStop: async (error, retryAt) => {
				stats.seconds = (Date.now() - started) / 1000;
				await job.fail(error, retryAt ?? undefined);
			},
		});
	} finally {
		// The screenshot browser of new covers, when one was started.
		await deps.covers?.close().catch(() => undefined);
	}
	stats.seconds = (Date.now() - started) / 1000;
	await job.progress(stats);
	await job.finish();
	return stats;
}
