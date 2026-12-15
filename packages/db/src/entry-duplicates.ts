import {
	type DedupeEntryInput,
	entryDedupeKeys,
	urlSpellings,
} from "@updatenight/types/entry-dedupe";
import { Entry } from "./models/entry.model.ts";

export { isDedupeKeyConflict } from "./duplicate-key.ts";

/**
 * The one duplicate check of catalog entries. Every insert path asks it
 * before it creates an entry, and answers a duplicate key error of the
 * unique `dedupeKeys` index (two writers at once) with it.
 */

export interface DuplicateEntry {
	_id: unknown;
	kind: string;
	name: string;
	slug: string;
	status: string;
}

const STATUS_RANK: Record<string, number> = {
	published: 0,
	draft: 1,
	archived: 2,
};

const SELECT = "kind slug name status duplicateOf";

type Row = DuplicateEntry & { duplicateOf?: unknown };

function text(value: unknown): string | undefined {
	return typeof value === "string" ? value : undefined;
}

/**
 * The entry that `input` would repeat, or null: one holding any of its keys,
 * or (for entries stored before the keys) one of the same kind with the same
 * homepage or repo in any spelling. A merged duplicate gives the entry it
 * was merged into. Published entries win over drafts, drafts over archived.
 */
export async function findDuplicateEntry(
	fields: DedupeEntryInput | Readonly<Record<string, unknown>>,
	options: { excludeId?: unknown } = {}
): Promise<DuplicateEntry | null> {
	const input: DedupeEntryInput = {
		kind: text(fields.kind),
		name: text(fields.name),
		homepageUrl: text(fields.homepageUrl),
		repoUrl: text(fields.repoUrl),
	};
	const keys = entryDedupeKeys(input);
	if (!keys) {
		return null;
	}
	const urls = keys
		.filter((key) => key.startsWith("url:"))
		.flatMap((key) => urlSpellings(key.slice(key.indexOf(":", 4) + 1)));
	const or: Record<string, unknown>[] = [{ dedupeKeys: { $in: keys } }];
	if (urls.length > 0) {
		// A stored entry with another repo is another product, even on the
		// same homepage (one company site, many repos).
		const sameRepo = [null, "", ...urlSpellings(input.repoUrl)];
		or.push(
			{
				kind: input.kind,
				homepageUrl: { $in: urls },
				repoUrl: { $in: sameRepo },
			},
			{ kind: input.kind, repoUrl: { $in: urls } }
		);
	}
	const rows = (await Entry.find({
		$or: or,
		...(options.excludeId ? { _id: { $ne: options.excludeId } } : {}),
	})
		.select(SELECT)
		.limit(10)
		.lean()) as unknown as Row[];
	const best = [...rows].sort(
		(a, b) => (STATUS_RANK[a.status] ?? 3) - (STATUS_RANK[b.status] ?? 3)
	)[0];
	if (!best) {
		return null;
	}
	if (best.duplicateOf) {
		const kept = (await Entry.findById(best.duplicateOf)
			.select(SELECT)
			.lean()) as unknown as Row | null;
		if (kept) {
			return kept;
		}
	}
	return best;
}
