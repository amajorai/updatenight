import { entryDedupeKeys } from "@updatenight/types/entry-dedupe";
import { assessEntryText } from "@updatenight/types/entry-safety";
import type mongoose from "mongoose";

/**
 * Keeps the dedupe keys of every entry current and holds scraped junk back.
 *
 * - A new entry from a scraper gets all its keys, so the unique index turns
 *   a second copy of the same product into a duplicate key error (code
 *   11000) that the caller answers by linking the existing entry.
 * - An entry a person decided on (the admin form, an approved request) and
 *   every change to an existing entry get only the keys no other entry
 *   holds, so an edit never fails on a duplicate that is still waiting for
 *   the cleanup.
 * - A merged duplicate (`duplicateOf` set) has no keys.
 * - A new scraped entry whose text fails the safety checks is saved as a
 *   draft with the reasons in `safetyFlags`, never published.
 */

const KEY_FIELDS = ["kind", "name", "homepageUrl", "repoUrl"] as const;

interface KeyedFields {
	duplicateOf?: unknown;
	homepageUrl?: string | null;
	kind?: string | null;
	name?: string | null;
	repoUrl?: string | null;
	source?: { kind?: string | null; ref?: string | null } | null;
}

type AnyModel = mongoose.Model<unknown>;

/** Entries a person added on purpose: the admin form and approved requests. */
export function isHumanDecided(source: KeyedFields["source"]): boolean {
	return (
		source?.kind === "manual" || (source?.ref ?? "").startsWith("tool-request:")
	);
}

/** The keys among `keys` that no other entry holds, or undefined. */
export async function freeDedupeKeys(
	model: AnyModel,
	keys: readonly string[],
	ownId: unknown
): Promise<string[] | undefined> {
	const taken = (await model
		.find({
			dedupeKeys: { $in: keys },
			...(ownId ? { _id: { $ne: ownId } } : {}),
		})
		.select("dedupeKeys")
		.lean()) as unknown as { dedupeKeys?: string[] }[];
	const held = new Set(taken.flatMap((row) => row.dedupeKeys ?? []));
	const free = keys.filter((key) => !held.has(key));
	return free.length > 0 ? free : undefined;
}

interface EntryDoc extends KeyedFields {
	_id: unknown;
	constructor: unknown;
	dedupeKeys?: string[];
	description?: string | null;
	isModified(path: string): boolean;
	isNew: boolean;
	safetyFlags?: string[];
	status?: string | null;
	tagline?: string | null;
}

function holdBackJunk(doc: EntryDoc): void {
	if (!doc.isNew || doc.status !== "published" || isHumanDecided(doc.source)) {
		return;
	}
	const verdict = assessEntryText(
		{ name: doc.name, tagline: doc.tagline, description: doc.description },
		// An empty description is the publish rule's call, not a safety one.
		{ component: doc.kind === "component", requireDescription: false }
	);
	if (!verdict.ok) {
		doc.status = "draft";
		doc.safetyFlags = verdict.reasons;
	}
}

async function keysOnSave(doc: EntryDoc): Promise<void> {
	if (doc.duplicateOf) {
		doc.dedupeKeys = undefined;
		return;
	}
	const changed =
		doc.isNew || KEY_FIELDS.some((field) => doc.isModified(field));
	if (!changed) {
		return;
	}
	const keys = entryDedupeKeys(doc);
	if (!keys) {
		doc.dedupeKeys = undefined;
		return;
	}
	doc.dedupeKeys =
		doc.isNew && !isHumanDecided(doc.source)
			? keys
			: await freeDedupeKeys(doc.constructor as AnyModel, keys, doc._id);
}

type Update = Record<string, unknown> & {
	$set?: Record<string, unknown>;
	$setOnInsert?: Record<string, unknown>;
	$unset?: Record<string, unknown>;
};

function plainFields(update: Update): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(update).filter(([key]) => !key.startsWith("$"))
	);
}

/** The fields an update writes: $setOnInsert, then $set and plain fields. */
function writtenFields(update: Update): Record<string, unknown> {
	return {
		...(update.$setOnInsert ?? {}),
		...plainFields(update),
		...(update.$set ?? {}),
	};
}

function touchesKeys(update: Update): boolean {
	const written = writtenFields(update);
	if ("dedupeKeys" in written || "dedupeKeys" in (update.$unset ?? {})) {
		return false;
	}
	return (
		KEY_FIELDS.some((field) => field in written) ||
		"repoUrl" in (update.$unset ?? {}) ||
		"duplicateOf" in written
	);
}

interface UpdateQuery {
	getFilter(): Record<string, unknown>;
	getUpdate(): unknown;
	model: AnyModel;
	setUpdate(update: Update): void;
}

async function keysOnUpdate(query: UpdateQuery): Promise<void> {
	const update = query.getUpdate() as Update | null;
	if (!update || Array.isArray(update) || !touchesKeys(update)) {
		return;
	}
	const current = (await query.model
		.findOne(query.getFilter())
		.select("kind name homepageUrl repoUrl duplicateOf")
		.lean()) as (KeyedFields & { _id: unknown }) | null;
	const merged: KeyedFields = { ...(current ?? {}), ...writtenFields(update) };
	if ("repoUrl" in (update.$unset ?? {})) {
		merged.repoUrl = undefined;
	}
	const keys = merged.duplicateOf ? undefined : entryDedupeKeys(merged);
	const free = keys
		? await freeDedupeKeys(query.model, keys, current?._id)
		: undefined;
	if (free) {
		update.$set = { ...(update.$set ?? {}), dedupeKeys: free };
	} else if (current) {
		update.$unset = { ...(update.$unset ?? {}), dedupeKeys: 1 };
	}
	query.setUpdate(update);
}

export function addEntryDedupeHooks(schema: mongoose.Schema): void {
	schema.pre("save", async function entryKeysOnSave() {
		const doc = this as unknown as EntryDoc;
		holdBackJunk(doc);
		await keysOnSave(doc);
	});
	schema.pre(["updateOne", "findOneAndUpdate"], async function entryKeys() {
		await keysOnUpdate(this as unknown as UpdateQuery);
	});
}
