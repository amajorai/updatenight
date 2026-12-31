/**
 * `bun run bulk entry-texts`: published entries without a tagline or a
 * description (issue #687). Without a flag it only lists them. --preview
 * reads the repository or website of each, asks the model with the prompt
 * new entries go through, and shows the texts. --write also stores them.
 *
 * Only empty fields are filled: tagline, description, categories and tags.
 * The rule for publishing a new entry decides whether an answer is good
 * enough; else the entry stays as it is.
 */
import { assessEntryText } from "@updatenight/types/entry-safety";
import { errorText } from "../error-text.ts";
import { canonicalizeUrl } from "./canonical-url.ts";
import type { PipelineDeps } from "./deps.ts";
import { type ExtractAnswer, ExtractAnswerSchema } from "./extract-entry.ts";
import {
	buildExtractPrompt,
	extractSystemPrompt,
	PUBLISH_CONFIDENCE,
	sortCategoriesAndTags,
	stripDashes,
} from "./extract-rules.ts";
import {
	askStageModel,
	countStageError,
	runStagePool,
	type StageResult,
} from "./stage-run.ts";
import type { TriageKind } from "./triage-rules.ts";

export const DEFAULT_ENTRY_TEXTS_LIMIT = 50;
const CONCURRENCY = 4;
const TIMEOUT_MS = 240_000;
const FIELDS = ["tagline", "description", "categories", "tags"] as const;

type TextFields = Partial<
	Record<(typeof FIELDS)[number], readonly string[] | string>
>;

interface TextRow extends TextFields {
	_id: unknown;
	homepageUrl?: string;
	kind?: string;
	name?: string;
	repoUrl?: string;
	slug?: string;
}

export interface EntryTextsOptions {
	limit?: number;
	/** Ask the model and show its texts, store nothing. */
	preview?: boolean;
	write?: boolean;
}

const WITHOUT_TEXT = {
	$or: [
		{ tagline: null },
		{ tagline: "" },
		{ description: null },
		{ description: "" },
	],
	// A component gets its text from its library.
	kind: { $ne: "component" },
	status: "published",
};

/** The texts of the answer for the fields that are empty on the entry. */
function textsFor(row: TextRow, answer: ExtractAnswer): TextFields {
	const found: TextFields = {
		description: stripDashes(answer.description ?? ""),
		tagline: stripDashes(answer.tagline ?? ""),
		...sortCategoriesAndTags(answer.categories, answer.tags),
	};
	return Object.fromEntries(
		FIELDS.filter((field) => !row[field]?.length && found[field]?.length).map(
			(field) => [field, found[field]]
		)
	);
}

/** Why the answer is not used, or undefined when it is good. */
function refusal(
	row: TextRow,
	answer: ExtractAnswer,
	texts: TextFields
): string | undefined {
	if (answer.verdict !== "entry") {
		return `the model answered "${answer.verdict}"`;
	}
	if (answer.confidence < PUBLISH_CONFIDENCE) {
		return `the model was not sure (${answer.confidence})`;
	}
	const tagline = String(texts.tagline ?? row.tagline ?? "");
	const description = String(texts.description ?? row.description ?? "");
	if (!(tagline && description)) {
		return "the answer has no text";
	}
	const { ok, reasons } = assessEntryText({
		description,
		name: row.name,
		tagline,
	});
	return ok ? undefined : `safety check: ${reasons.join(", ")}`;
}

export async function runEntryTexts(
	deps: PipelineDeps,
	options: EntryTextsOptions = {}
): Promise<StageResult> {
	const { Entry } = deps.models;
	const ask = Boolean(options.write || options.preview);
	const label = options.write ? "entry-texts" : "entry-texts (dry run)";
	const log = (row: TextRow, line: string) =>
		deps.log(`${label}: ${row.kind}/${row.slug} ${line}`);
	if (ask) {
		deps.ai.requireLogin();
	}
	await deps.connect();
	const started = Date.now();
	const found: number = await Entry.countDocuments(WITHOUT_TEXT);
	const rows: TextRow[] = await Entry.find(WITHOUT_TEXT)
		.select({
			categories: 1,
			description: 1,
			homepageUrl: 1,
			kind: 1,
			name: 1,
			repoUrl: 1,
			slug: 1,
			tagline: 1,
			tags: 1,
		})
		.sort({ _id: 1 })
		.limit(options.limit ?? DEFAULT_ENTRY_TEXTS_LIMIT)
		.lean();
	const stats: StageResult = {
		calls: 0,
		callSeconds: 0,
		changed: 0,
		errors: 0,
		found,
		items: rows.length,
		seconds: 0,
		skipped: 0,
		written: 0,
	};
	const skip = (row: TextRow, reason: string) => {
		stats.skipped = (stats.skipped ?? 0) + 1;
		log(row, `left as it is: ${reason}`);
	};

	const store = async (row: TextRow, texts: TextFields) => {
		// The fields as they were read: an entry edited meanwhile stays.
		const asRead = Object.fromEntries(
			FIELDS.map((field) => [field, row[field] ?? null])
		);
		const { matchedCount } = await Entry.updateOne(
			{ ...asRead, _id: row._id, status: "published" },
			{ $set: texts }
		);
		const key = matchedCount > 0 ? "written" : "changed";
		stats[key] = (stats[key] ?? 0) + 1;
	};

	const fill = async (row: TextRow) => {
		const link = row.repoUrl || row.homepageUrl || "";
		const url = canonicalizeUrl(link);
		if (!url) {
			skip(row, "no link to read");
			return;
		}
		const content = await deps.fetchContent(url);
		if (content.state !== "ok") {
			skip(row, `${url} is ${content.state}: ${content.error ?? "no reason"}`);
			return;
		}
		const answer = await askStageModel(deps, stats, {
			model: deps.ai.extractModel,
			prompt: buildExtractPrompt({
				content: content.text,
				kindHint: row.kind as TriageKind,
				url,
			}),
			schema: ExtractAnswerSchema,
			system: extractSystemPrompt(),
			timeoutMs: TIMEOUT_MS,
		});
		const texts = textsFor(row, answer);
		const reason = refusal(row, answer, texts);
		if (reason) {
			skip(row, reason);
			return;
		}
		log(row, JSON.stringify(texts));
		if (options.write) {
			await store(row, texts);
		}
	};

	const work = async (row: TextRow) => {
		if (!ask) {
			const missing = FIELDS.filter((field) => !row[field]?.length);
			log(row, `has no ${missing.join(", ")}`);
			return;
		}
		try {
			await fill(row);
		} catch (error) {
			await countStageError(deps, stats, error, () => {
				log(row, `failed: ${errorText(error)}`);
				return Promise.resolve();
			});
		}
	};

	await runStagePool({
		concurrency: CONCURRENCY,
		items: rows,
		limitRetryAt: deps.ai.limitRetryAt,
		stage: "entry-texts",
		work,
	});
	stats.seconds = (Date.now() - started) / 1000;
	deps.log(
		`${label}: ${found} entries without text, ${stats.items} looked at, ${stats.written} written, ${stats.skipped} left as they are, ${stats.changed} edited meanwhile, ${stats.errors} errors`
	);
	return stats;
}
