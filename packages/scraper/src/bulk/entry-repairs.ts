/**
 * Three repairs of stored entries (issues #687 and #679). Without --write
 * they only report. Every line shows the old values before the new ones.
 *
 * - `bun run bulk entry-dates`: a published entry without a publishing date
 *   gets the date it was created. Such an entry stands last in every list
 *   that is sorted by date. Today's date would make it look new.
 * - `bun run bulk entry-links`: takes our own `ref=updatenight` out of the
 *   stored links. The site adds it when it shows an outbound link.
 * - `bun run bulk entry-codes`: turns a character code that a reader left in
 *   a text, such as `&#x27;`, into the character. Nothing else of the text
 *   changes and no source is read again.
 */
import { errorMessage } from "../error-text.ts";
import type { Model } from "./deps.ts";
import { decodeEntities } from "./page-text.ts";

export const DEFAULT_ENTRY_REPAIR_LIMIT = 50;

const LINK_FIELDS = ["homepageUrl", "repoUrl", "docsUrl"] as const;
const TEXT_FIELDS = ["tagline", "description"] as const;
const CHAR_CODE = "&#(?:x[0-9a-f]+|[0-9]+);";
const CHAR_CODE_RE = new RegExp(CHAR_CODE, "gi");
const OWN_REF = "[?&]ref=updatenight(&|#|$)";
const OWN_REF_RE = /([?&])ref=updatenight(?:(&)|(?=#|$))/gi;

export interface EntryRepairOptions {
	limit?: number;
	write?: boolean;
}

export interface EntryRepairResult {
	errors: number;
	/** Every entry that needs the repair. */
	found: number;
	repaired: number;
}

interface EntryRow {
	_id: { getTimestamp?: () => Date };
	createdAt?: Date;
	description?: string;
	docsUrl?: string;
	homepageUrl?: string;
	kind?: string;
	repoUrl?: string;
	slug?: string;
	tagline?: string;
}

interface Change {
	set: Record<string, unknown>;
	/** The values as they were read: an entry edited since is left alone. */
	was: Record<string, unknown>;
}

interface Repair {
	changeOf: (row: EntryRow) => Change;
	command: string;
	/** Passed on to the update. */
	update?: Record<string, unknown>;
}

async function repairRows(
	Entry: Model,
	rows: readonly EntryRow[],
	repair: Repair,
	options: EntryRepairOptions,
	log: (line: string) => void
): Promise<EntryRepairResult> {
	const label = options.write ? repair.command : `${repair.command} (dry run)`;
	const result: EntryRepairResult = {
		errors: 0,
		found: rows.length,
		repaired: 0,
	};
	const limit = options.limit ?? DEFAULT_ENTRY_REPAIR_LIMIT;
	for (const row of rows.slice(0, limit)) {
		const { set, was } = repair.changeOf(row);
		const name = `${row.kind}/${row.slug}`;
		log(`${label}: ${name} ${JSON.stringify(was)} -> ${JSON.stringify(set)}`);
		if (!options.write) {
			continue;
		}
		try {
			const written = await Entry.updateOne(
				{ _id: row._id, ...was },
				{ $set: set },
				repair.update
			);
			result.repaired += written.matchedCount;
		} catch (error) {
			result.errors++;
			log(`${label}: ${name} failed: ${errorMessage(error)}`);
		}
	}
	log(
		`${label}: ${result.found} found, ${result.repaired} repaired, ${result.errors} errors`
	);
	return result;
}

/** When the entry was stored; its id knows it too. */
function createdOf(row: EntryRow): Date | undefined {
	return row.createdAt ?? row._id.getTimestamp?.();
}

export async function runEntryDates(
	Entry: Model,
	options: EntryRepairOptions,
	log: (line: string) => void
): Promise<EntryRepairResult> {
	const rows: EntryRow[] = await Entry.find({
		publishedAt: null,
		status: "published",
	})
		.select({ createdAt: 1, kind: 1, slug: 1 })
		.sort({ _id: 1 })
		.lean();
	return await repairRows(
		Entry,
		rows.filter(createdOf),
		{
			changeOf: (row) => ({
				set: { publishedAt: createdOf(row) },
				was: { publishedAt: null },
			}),
			command: "entry-dates",
			// The entry itself did not change, so it is not "updated" today.
			update: { timestamps: false },
		},
		options,
		log
	);
}

/** The link without our own `ref=updatenight`; the rest stays as it is. */
export function withoutOwnRef(link: string): string {
	return link.replace(OWN_REF_RE, (_match, before: string, more?: string) =>
		more ? before : ""
	);
}

function linkChange(row: EntryRow): Change {
	const change: Change = { set: {}, was: {} };
	for (const field of LINK_FIELDS) {
		const link = row[field];
		const clean = link && withoutOwnRef(link);
		if (clean && clean !== link) {
			change.was[field] = link;
			change.set[field] = clean;
		}
	}
	return change;
}

export async function runEntryLinks(
	Entry: Model,
	options: EntryRepairOptions,
	log: (line: string) => void
): Promise<EntryRepairResult> {
	const rows: EntryRow[] = await Entry.find({
		$or: LINK_FIELDS.map((field) => ({
			[field]: { $options: "i", $regex: OWN_REF },
		})),
		status: { $ne: "archived" },
	})
		.select({ docsUrl: 1, homepageUrl: 1, kind: 1, repoUrl: 1, slug: 1 })
		.sort({ _id: 1 })
		.lean();
	return await repairRows(
		Entry,
		rows,
		{ changeOf: linkChange, command: "entry-links" },
		options,
		log
	);
}

/** The text with every character code as its character; all else stays. */
export function withoutCharCodes(text: string): string {
	return text.replace(
		CHAR_CODE_RE,
		// A code without a character stays readable, so a person sees it.
		(code) => decodeEntities(code) || code
	);
}

function textChange(row: EntryRow): Change {
	const change: Change = { set: {}, was: {} };
	for (const field of TEXT_FIELDS) {
		const text = row[field];
		const clean = text && withoutCharCodes(text);
		if (clean && clean !== text) {
			change.was[field] = text;
			change.set[field] = clean;
		}
	}
	return change;
}

export async function runEntryCodes(
	Entry: Model,
	options: EntryRepairOptions,
	log: (line: string) => void
): Promise<EntryRepairResult> {
	const rows: EntryRow[] = await Entry.find({
		$or: TEXT_FIELDS.map((field) => ({
			[field]: { $options: "i", $regex: CHAR_CODE },
		})),
		status: { $ne: "archived" },
	})
		.select({ description: 1, kind: 1, slug: 1, tagline: 1 })
		.sort({ _id: 1 })
		.lean();
	return await repairRows(
		Entry,
		rows.filter((row) => Object.keys(textChange(row).set).length > 0),
		{
			changeOf: textChange,
			command: "entry-codes",
			// The words are the same, so the entry is not "updated" today.
			update: { timestamps: false },
		},
		options,
		log
	);
}
