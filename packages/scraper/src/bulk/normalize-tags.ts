/**
 * Brings the tags of the entries and the topics of the news that are already
 * stored into their main form ("agents" to "ai-agents"), with the same
 * function every writer uses. Reports only, unless it is told to apply. A
 * second run finds nothing left to change. Every row it writes gets a line
 * with its id and its tags before and after: two spellings that became one
 * cannot be told apart later, so that line is the only way back: `--undo`
 * reads those lines and puts the old tags back, and the follows of them.
 */
import { readFileSync } from "node:fs";
import {
	canonicalNewsTopic,
	canonicalTag,
	tagKey,
} from "@updatenight/types/tags";
import type { Model } from "./deps.ts";
import { normalizeFollows, undoNormalizeFollows } from "./normalize-follows.ts";

const SAMPLES = 15;
const DEFAULT_LIMIT = 5000;

export interface NormalizeTagsOptions {
	/** The most rows to change in this run, entries and news together. */
	limit?: number;
	/** The kept output of a write: put its rows back instead. */
	undo?: string;
	/** Write the changes. Without it the command only reports. */
	write?: boolean;
}

export interface NormalizeTagsDeps {
	log: (line: string) => void;
	/** With Follow the command also moves the follows of a merged tag. */
	models: { Entry: Model; Follow?: Model; News: Model };
}

export interface NormalizeTagsResult {
	entries: number;
	/** Rows that still have an old spelling: over the limit, or just edited. */
	left: number;
	news: number;
}

interface TagRow {
	after: string[];
	before: string[];
	id: unknown;
}

/** `normalize-tags [--write] [--limit N]`, or `--undo <log> [--write]` */
export function parseNormalizeTagsArgs(
	argv: readonly string[]
): NormalizeTagsOptions {
	const options: NormalizeTagsOptions = {};
	const flags = argv[Symbol.iterator]();
	for (const flag of flags) {
		if (flag === "--write") {
			options.write = true;
		} else if (flag === "--limit") {
			const limit = Number(flags.next().value);
			if (!(Number.isInteger(limit) && limit > 0)) {
				throw new Error("--limit needs a positive whole number");
			}
			options.limit = limit;
		} else if (flag === "--undo") {
			const file = flags.next().value;
			if (!file || file.startsWith("-")) {
				throw new Error("--undo needs the file with the output of the write");
			}
			options.undo = file;
		} else if (flag !== "--dry-run") {
			throw new Error(`Unknown flag for normalize-tags: ${flag}`);
		}
	}
	refuseMixedFlags(options, argv);
	return options;
}

function refuseMixedFlags(
	{ limit, undo, write }: NormalizeTagsOptions,
	argv: readonly string[]
) {
	if (write && argv.includes("--dry-run")) {
		throw new Error("Use --write or --dry-run, not both");
	}
	if (undo && limit) {
		throw new Error("--undo puts back the whole file, without --limit");
	}
}

/** Main forms without repeats. A tag with nothing left of it stays as it is. */
export function mainForms(
	tags: readonly string[],
	canonical: (tag: string) => string
): string[] {
	return [...new Set(tags.map((tag) => canonical(tag) || tag))];
}

async function readRows(
	model: Model,
	field: "tags" | "topics",
	canonical: (tag: string) => string
): Promise<TagRow[]> {
	const rows: Record<string, unknown>[] = await model
		.find({ [`${field}.0`]: { $exists: true } })
		.select({ [field]: 1 })
		.sort({ _id: 1 })
		.lean();
	return rows.map((row) => {
		const before = row[field] as string[];
		return { id: row._id, before, after: mainForms(before, canonical) };
	});
}

const isChanged = ({ after, before }: TagRow) =>
	after.length !== before.length ||
	after.some((tag, index) => tag !== before[index]);

/** Different tags that differ only in plural or hyphens, for a person to judge. */
export function lookAlikes(lists: readonly (readonly string[])[]): string[] {
	const byKey = new Map<string, Set<string>>();
	for (const tag of lists.flat()) {
		const key = tagKey(tag);
		byKey.set(key, (byKey.get(key) ?? new Set()).add(tag));
	}
	return [...byKey.values()]
		.filter((tags) => tags.size > 1)
		.map((tags) => [...tags].sort().join(" / "))
		.sort();
}

/** Writes the rows and logs each one that changed; returns how many. */
async function writeRows(
	model: Model,
	field: "tags" | "topics",
	rows: readonly TagRow[],
	log: (line: string) => void
): Promise<number> {
	let written = 0;
	for (const { after, before, id } of rows) {
		// Only while the row still has the tags that were read, so an edit made
		// in the meantime is never lost. The date of the row stays: nothing in
		// it is news to a reader.
		const result = await model.updateOne(
			{ _id: id, [field]: before },
			{ $set: { [field]: after } },
			{ timestamps: false }
		);
		if (result.matchedCount > 0) {
			written += result.matchedCount;
			log(
				`normalize-tags: changed ${field} of ${String(id)}: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`
			);
		}
	}
	return written;
}

export async function runNormalizeTags(
	{ log, models }: NormalizeTagsDeps,
	{ write = false, limit = DEFAULT_LIMIT }: NormalizeTagsOptions = {}
): Promise<NormalizeTagsResult> {
	const entries = await readRows(models.Entry, "tags", canonicalTag);
	const news = await readRows(models.News, "topics", canonicalNewsTopic);
	const changedEntries = entries.filter(isChanged);
	const changedNews = news.filter(isChanged);
	const found = changedEntries.length + changedNews.length;
	log(
		`normalize-tags: ${changedEntries.length} of ${entries.length} entries and ${changedNews.length} of ${news.length} news have a tag in an old spelling`
	);
	for (const { after, before } of [
		...changedNews.slice(0, SAMPLES),
		...changedEntries.slice(0, SAMPLES),
	]) {
		log(`  ${before.join(", ")} -> ${after.join(", ")}`);
	}
	const alike = lookAlikes([...entries, ...news].map((row) => row.after));
	if (alike.length > 0) {
		log(`normalize-tags: look alike, not merged: ${alike.join("; ")}`);
	}
	// The news first: it is the smaller part, so a small limit reaches both.
	const newsPart = changedNews.slice(0, limit);
	const entryPart = changedEntries.slice(0, limit - newsPart.length);
	if (!write) {
		log(
			`normalize-tags: dry run, nothing written; --write would change ${newsPart.length + entryPart.length} rows`
		);
		return { entries: 0, news: 0, left: found };
	}
	const newsWritten = await writeRows(models.News, "topics", newsPart, log);
	const entriesWritten = await writeRows(models.Entry, "tags", entryPart, log);
	const left = found - newsWritten - entriesWritten;
	log(
		`normalize-tags: changed ${entriesWritten} entries and ${newsWritten} news, ${left} rows left`
	);
	return { entries: entriesWritten, news: newsWritten, left };
}

const CHANGED_RE =
	/normalize-tags: changed (tags|topics) of (\S+): (\[.*\]) -> (\[.*\])$/;

interface UndoRow extends TagRow {
	field: "tags" | "topics";
}

/** The rows of a kept output, the last change first. Other lines are skipped. */
export function parseChangeLog(text: string): UndoRow[] {
	const rows: UndoRow[] = [];
	for (const line of text.split("\n")) {
		const match = CHANGED_RE.exec(line.trimEnd());
		if (match) {
			const [, field, id, before, after] = match;
			rows.push({
				field: field as UndoRow["field"],
				id,
				// Back again: what the write stored is what must still be there.
				before: JSON.parse(after as string),
				after: JSON.parse(before as string),
			});
		}
	}
	return rows.reverse();
}

/** Puts the rows of a kept output back, but not those edited since. */
export async function undoNormalizeTags(
	{ log, models }: NormalizeTagsDeps,
	text: string,
	write = false
): Promise<{ found: number; undone: number }> {
	const rows = parseChangeLog(text);
	if (!write) {
		log(
			`normalize-tags: dry run, nothing written; --write would put back ${rows.length} rows`
		);
		return { found: rows.length, undone: 0 };
	}
	let undone = 0;
	for (const row of rows) {
		const model = row.field === "tags" ? models.Entry : models.News;
		undone += await writeRows(model, row.field, [row], log);
	}
	log(
		`normalize-tags: put back ${undone} rows, left ${rows.length - undone} that were edited since`
	);
	return { found: rows.length, undone };
}

/** The command: an undo when a kept output is named, else the repair. */
export async function runNormalizeTagsCommand(
	deps: NormalizeTagsDeps,
	{ undo, ...options }: NormalizeTagsOptions
): Promise<void> {
	const { log, models } = deps;
	const follows = models.Follow ? { Follow: models.Follow, log } : null;
	if (undo) {
		const text = readFileSync(undo, "utf8");
		await undoNormalizeTags(deps, text, options.write);
		if (follows) {
			await undoNormalizeFollows(follows, text, options.write);
		}
		return;
	}
	await runNormalizeTags(deps, options);
	if (follows) {
		await normalizeFollows(follows, options.write);
	}
}
