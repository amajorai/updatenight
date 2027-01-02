/**
 * Everything that points to an entry, and how it goes along when the entry is
 * merged into another one (issue #706): saves, likes, comments, views and the
 * rest. Each row is changed by itself, with a line of what it was, so a run
 * that stops half way can be started again. A person has one save, like or
 * report on the entry that stays, also when both entries had one: then the
 * second row stays with the archived entry, which no page shows.
 */
import { CommunityPost } from "@updatenight/db/models/community-post.model";
import { Deal } from "@updatenight/db/models/deal.model";
import { Entry } from "@updatenight/db/models/entry.model";
import { EntryFileBundle } from "@updatenight/db/models/entry-file-bundle.model";
import { EntryPictureChange } from "@updatenight/db/models/entry-picture-change.model";
import { FeedSignal } from "@updatenight/db/models/feed-signal.model";
import { ItemReaction } from "@updatenight/db/models/item-reaction.model";
import { LibraryItem } from "@updatenight/db/models/library-item.model";
import { News } from "@updatenight/db/models/news.model";
import { NewsletterIssue } from "@updatenight/db/models/newsletter-issue.model";
import { OutreachTarget } from "@updatenight/db/models/outreach-target.model";
import { RawSource } from "@updatenight/db/models/raw-source.model";
import { Report } from "@updatenight/db/models/report.model";
import { Save } from "@updatenight/db/models/save.model";
import { SelfLibrary } from "@updatenight/db/models/self-library.model";
import { SharedStack } from "@updatenight/db/models/shared-stack.model";
import { Sponsorship } from "@updatenight/db/models/sponsorship.model";
import { ToolRequest } from "@updatenight/db/models/tool-request.model";
import { UpdateRequest } from "@updatenight/db/models/update-request.model";
import { View } from "@updatenight/db/models/view.model";

// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
export type Row = any;

/** An entry at one end of a merge, with the address of its page. */
export interface Place {
	href: string | null;
	id: string;
	slug: string;
}

export interface Pair {
	/** Archived by an earlier run: what its people had double stays as it is. */
	done: boolean;
	from: Place;
	to: Place;
}

/** One write. `was` is the line for the log: the old values, for an undo. */
export interface Change {
	filter: Row;
	/** The row has to be as it was read, or the run stops. */
	guarded?: boolean;
	reference: string;
	update: Row;
	was: string;
}

interface Reference {
	/** Copied from the entry into the row (or the item of its list). */
	copies?: (to: Place) => Record<string, string>;
	/** Fields to read besides the id. */
	fields?: string;
	filter?: Row;
	/** What the row that stays takes over from the second one of a person. */
	join?: (row: Row, twin: Row, pair: Pair) => Change[];
	/** The field with a list of entries, when the row has more than one. */
	list?: string;
	// biome-ignore lint/suspicious/noExplicitAny: models of different rows
	model: any;
	/** Its name in the report. */
	name: string;
	/** Whose row it is: one of them for each entry. */
	owner?: (row: Row) => string | null;
	path: string;
	/** How many of the two rows are of the same people, 1 when not given. */
	same?: (row: Row, twin: Row) => number;
	/** History of the entry itself: only counted. */
	stays?: true;
}

const NOTE_MAX_LENGTH = 4096;
const CARD_ACTIONS = ["more-like-this", "not-interested"];

const onlyOne = () => "one";

function valueAt(row: Row, path: string): Row {
	return path.split(".").reduce((value, key) => value?.[key], row);
}

const missingIn = (kept: Row[] = [], more: Row[] = []): Row[] => {
	const have = new Set(kept.map(String));
	return more.filter((one) => !have.has(String(one)));
};

/** Both notes in one, unless it is there already or gets too long. */
function joinedNote(kept = "", more = ""): string | undefined {
	if (!more || kept.includes(more)) {
		return;
	}
	const note = kept ? `${kept}\n\n${more}` : more;
	return note.length <= NOTE_MAX_LENGTH ? note : undefined;
}

/** The save that stays gets the tags, folders and note of the other one. */
function joinSaves(row: Row, twin: Row, pair: Pair): Change[] {
	// Not a second time: the person can have taken a tag off since.
	if (pair.done) {
		return [];
	}
	const tags = missingIn(twin.tags, row.tags);
	const folders = missingIn(twin.collectionIds, row.collectionIds);
	const note = joinedNote(twin.note, row.note);
	if (tags.length + folders.length === 0 && !note) {
		return [];
	}
	const { _id, collectionIds, note: oldNote, tags: oldTags } = twin;
	const change = {
		filter: { _id, note: oldNote ?? null },
		guarded: true,
		reference: "saves",
		update: {
			$addToSet: { collectionIds: { $each: folders }, tags: { $each: tags } },
			...(note ? { $set: { note } } : {}),
		},
		was: JSON.stringify({ _id, collectionIds, note: oldNote, tags: oldTags }),
	};
	twin.collectionIds = [...(collectionIds ?? []), ...folders];
	twin.tags = [...(oldTags ?? []), ...tags];
	twin.note = note ?? oldNote;
	return [change];
}

/** All likes of one entry are one row, so the people move, each once. */
function joinLikes(row: Row, twin: Row): Change[] {
	const people: string[] = row.likedBy ?? [];
	if (people.length === 0) {
		return [];
	}
	const line = ({ _id, likedBy }: Row) => JSON.stringify({ _id, likedBy });
	const changes = [
		{
			filter: { _id: twin._id },
			reference: "likes",
			update: { $addToSet: { likedBy: { $each: people } } },
			was: line(twin),
		},
		{
			filter: { _id: row._id },
			reference: "likes",
			update: { $pullAll: { likedBy: people } },
			was: line(row),
		},
	];
	twin.likedBy = [...(twin.likedBy ?? []), ...missingIn(twin.likedBy, people)];
	row.likedBy = [];
	return changes;
}

/** A story that names both entries names the one that stays once. */
function leaveStory(row: Row, _twin: Row, { from }: Pair): Change[] {
	return [
		{
			filter: { _id: row._id },
			reference: "news",
			update: { $pull: { relatedEntries: from.id } },
			was: JSON.stringify({
				_id: row._id,
				relatedEntries: row.relatedEntries,
			}),
		},
	];
}

/** Each place that holds the id of an entry, see packages/db/src/models. */
export const REFERENCES: readonly Reference[] = [
	{
		fields: "userId organizationId tags note collectionIds",
		join: joinSaves,
		model: Save,
		name: "saves",
		owner: (row) =>
			row.organizationId ? `team ${row.organizationId}` : String(row.userId),
		path: "entryId",
	},
	{
		fields: "likedBy",
		filter: { itemType: "entry" },
		join: joinLikes,
		model: ItemReaction,
		name: "likes",
		owner: onlyOne,
		path: "itemId",
		same: (row, twin) =>
			row.likedBy.length - missingIn(twin.likedBy, row.likedBy).length,
	},
	{
		filter: { "target.itemType": "entry" },
		model: CommunityPost,
		name: "comments",
		path: "target.itemId",
	},
	{ model: View, name: "views", path: "entryId" },
	{
		fields: "userId action",
		filter: { targetType: "entry" },
		model: FeedSignal,
		name: "feed signals",
		// Opened and shared can be there often, a card action only once.
		owner: (row) => (CARD_ACTIONS.includes(row.action) ? row.userId : null),
		path: "targetId",
	},
	{
		fields: "reporterId",
		filter: { targetType: "entry" },
		model: Report,
		name: "reports",
		owner: (row) => row.reporterId,
		path: "targetId",
	},
	{ model: UpdateRequest, name: "change requests", path: "entryId" },
	{ model: LibraryItem, name: "saved pages", path: "entryId" },
	{ list: "picks", model: SelfLibrary, name: "picks", path: "picks.id" },
	{
		copies: ({ href, slug }) => ({ ...(href ? { href } : {}), slug }),
		list: "items",
		model: SharedStack,
		name: "shared stacks",
		path: "items.entryId",
	},
	{
		join: leaveStory,
		list: "relatedEntries",
		model: News,
		name: "news",
		path: "relatedEntries",
	},
	{ model: Deal, name: "deals", path: "entryId" },
	{
		fields: "status",
		model: Sponsorship,
		name: "sponsorships",
		path: "entryId",
	},
	{ model: RawSource, name: "source rows", path: "entryId" },
	{
		model: EntryFileBundle,
		name: "install files",
		owner: onlyOne,
		path: "entryId",
	},
	{
		copies: ({ slug }) => ({ "match.slug": slug }),
		fields: "match.slug",
		model: ToolRequest,
		name: "tool requests (match)",
		path: "match.entryId",
	},
	{
		copies: ({ slug }) => ({ "entry.slug": slug }),
		fields: "entry.slug",
		model: ToolRequest,
		name: "tool requests (entry)",
		path: "entry.entryId",
	},
	{ model: OutreachTarget, name: "outreach", path: "entryId" },
	{
		model: EntryPictureChange,
		name: "picture changes",
		path: "entryId",
		stays: true,
	},
	{
		list: "content.tools",
		model: NewsletterIssue,
		name: "newsletters",
		path: "content.tools.entryId",
		stays: true,
	},
];

/** The rows by name of the reference and then by id of the entry. */
export type Uses = Map<string, Map<string, Row[]>>;

const SIZES: Record<string, (row: Row) => number> = {
	likes: (row) => row.likedBy?.length ?? 0,
	shares: (row) => row.total ?? 0,
};

/** The name of the id in each item of a list; none when the item is the id. */
const itemKey = ({ list = "", path }: Reference) =>
	path.slice(list.length + 1) || null;

function idsIn(reference: Reference, row: Row): string[] {
	if (!reference.list) {
		return [String(valueAt(row, reference.path))];
	}
	const key = itemKey(reference);
	const items: Row[] = valueAt(row, reference.list) ?? [];
	return items.map((item) => String(key ? item?.[key] : item));
}

function byEntry(
	rows: readonly Row[],
	wanted: ReadonlySet<string>,
	idsOf: (row: Row) => string[]
): Map<string, Row[]> {
	const out = new Map<string, Row[]>();
	for (const row of rows) {
		for (const id of new Set(idsOf(row))) {
			if (wanted.has(id)) {
				out.set(id, [...(out.get(id) ?? []), row]);
			}
		}
	}
	return out;
}

/** Everything that points to these entries. Only reads. */
export async function loadUses(ids: readonly string[]): Promise<Uses> {
	const wanted = new Set(ids);
	const found = await Promise.all(
		REFERENCES.map(async (reference) => {
			const { fields = "", filter, list, model, name, path } = reference;
			const rows: Row[] = await model
				.find({ ...filter, [path]: { $in: [...ids] } })
				.select(`${list ?? path} ${fields}`.trim())
				.sort({ _id: 1 })
				.lean();
			const idsOf = (row: Row) => idsIn(reference, row);
			return [name, byEntry(rows, wanted, idsOf)] as const;
		})
	);
	// Counted by share-events.ts of the API in a collection without a model.
	const shares: Row[] = await Entry.db
		.collection("share_counts")
		.find({ targetId: { $in: [...ids] } })
		.toArray();
	return new Map([
		...found,
		["shares", byEntry(shares, wanted, (row) => [String(row.targetId)])],
	]);
}

/** How much points to these entries: { saves: 2, likes: 1 }. */
export function countUses(
	uses: Uses,
	ids: readonly string[]
): Record<string, number> {
	const out: Record<string, number> = {};
	for (const [name, rowsOf] of uses) {
		const rows = ids.flatMap((id) => rowsOf.get(id) ?? []);
		const size = SIZES[name] ?? (() => 1);
		const count = rows.reduce((sum: number, row) => sum + size(row), 0);
		if (count > 0) {
			out[name] = count;
		}
	}
	return out;
}

function twinOf(reference: Reference, row: Row, kept: Row[], toId: string) {
	if (reference.list) {
		return idsIn(reference, row).includes(toId) ? row : undefined;
	}
	const owner = reference.owner?.(row);
	return owner && kept.find((other) => reference.owner?.(other) === owner);
}

/** The row with the entry that stays in the place of the repeat. */
function moved(reference: Reference, row: Row, { from, to }: Pair): Change {
	const { copies, list, name, path } = reference;
	const copied = copies?.(to) ?? {};
	const filter = { _id: row._id, [path]: from.id };
	if (!list) {
		const old = Object.keys(copied).map((key) => [key, valueAt(row, key)]);
		return {
			filter,
			reference: name,
			update: { $set: { [path]: to.id, ...copied } },
			was: JSON.stringify({ ...filter, ...Object.fromEntries(old) }),
		};
	}
	const key = itemKey(reference);
	const was = JSON.stringify({ _id: row._id, [list]: row[list] });
	const at = idsIn(reference, row).indexOf(from.id);
	// The next repeat of the same run has to find it here.
	row[list][at] = key ? { ...row[list][at], ...copied, [key]: to.id } : to.id;
	const values = key ? { ...copied, [key]: to.id } : { "": to.id };
	return {
		filter,
		reference: name,
		update: {
			$set: Object.fromEntries(
				Object.entries(values).map(([field, value]) => [
					field ? `${list}.$.${field}` : `${list}.$`,
					value,
				])
			),
		},
		was,
	};
}

/**
 * The writes that bring everything from the repeat to the entry that stays.
 * `uses` follows along, so a second repeat of the same entry sees what the
 * first one brought. `same` counts the rows of people who had both.
 */
export function planUses(
	uses: Uses,
	pair: Pair
): { changes: Change[]; same: number } {
	const changes: Change[] = [];
	let same = 0;
	for (const reference of REFERENCES) {
		const rowsOf = uses.get(reference.name);
		if (reference.stays || !rowsOf) {
			continue;
		}
		const kept = rowsOf.get(pair.to.id) ?? [];
		const left: Row[] = [];
		for (const row of rowsOf.get(pair.from.id) ?? []) {
			if (SIZES[reference.name]?.(row) === 0) {
				left.push(row);
				continue;
			}
			const twin = twinOf(reference, row, kept, pair.to.id);
			if (twin) {
				same += reference.same?.(row, twin) ?? 1;
				changes.push(...(reference.join?.(row, twin, pair) ?? []));
				left.push(row);
			} else {
				changes.push(moved(reference, row, pair));
				kept.push(row);
			}
		}
		rowsOf.set(pair.to.id, kept);
		rowsOf.set(pair.from.id, left);
	}
	return { changes, same };
}

/** Writes one change. What a person did not touch keeps its dates. */
export async function writeChange(change: Change): Promise<void> {
	const { filter, guarded, update } = change;
	const reference = REFERENCES.find(({ name }) => name === change.reference);
	if (!reference) {
		throw new Error(`There is no reference named ${change.reference}`);
	}
	const { matchedCount } = await reference.model.updateOne(filter, update, {
		timestamps: false,
	});
	if (guarded && matchedCount === 0) {
		throw new Error(
			`${change.reference} ${filter._id} changed during the run. Run the same command again`
		);
	}
}
