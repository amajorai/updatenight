/**
 * An in-memory stand-in for the Entry model with the query subset the
 * component sync, the GitHub watch and the bulk stages use. Filters, updates
 * and sorts follow MongoDB through the shared memory-mongo helper. Tests only.
 */

import { fakeQuery } from "@updatenight/db/testing/fake-query";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
	sameValue,
	sortRows,
} from "@updatenight/db/testing/memory-mongo";

const clone = <T>(value: T): T => structuredClone(value);

export class FakeEntryModel {
	docs: Doc[] = [];
	private nextId = 1;

	constructor(seed: Doc[] = []) {
		for (const doc of seed) {
			this.docs.push({ _id: doc._id ?? this.newId(), ...doc });
		}
	}

	private newId(): string {
		return `id${String(this.nextId++).padStart(4, "0")}`;
	}

	find(filter: Doc = {}) {
		return fakeQuery((log) => {
			const found = this.docs.filter((doc) => matchesFilter(doc, filter));
			const sorted = log.sort ? sortRows(found, log.sort) : found;
			const rows = sorted.map(clone);
			return log.limit ? rows.slice(0, log.limit) : rows;
		});
	}

	distinct(field: string, filter: Doc = {}): Promise<unknown[]> {
		return this.find(filter).distinct(field);
	}

	findOne(filter: Doc) {
		return fakeQuery(() => {
			const found = this.docs.find((doc) => matchesFilter(doc, filter));
			return found ? clone(found) : null;
		});
	}

	findById(id: unknown) {
		return this.findOne({ _id: id });
	}

	// Throws the duplicate key error of the unique indexes: kind and slug, and
	// the slug of a component inside its library.
	private assertUnique(doc: Doc, ignoreId?: unknown) {
		for (const other of this.docs) {
			if (ignoreId !== undefined && sameValue(other._id, ignoreId)) {
				continue;
			}
			const slugClash =
				sameValue(other.kind, doc.kind) && sameValue(other.slug, doc.slug);
			const componentClash =
				doc.kind === "component" &&
				other.kind === "component" &&
				doc.parentLibraryId !== undefined &&
				sameValue(other.parentLibraryId, doc.parentLibraryId) &&
				sameValue(other.componentSlug, doc.componentSlug);
			if (slugClash || componentClash) {
				throw Object.assign(new Error("E11000 duplicate key"), {
					code: 11_000,
				});
			}
		}
	}

	create(doc: Doc) {
		const row = { _id: this.newId(), ...clone(doc) };
		this.assertUnique(row);
		this.docs.push(row);
		return Promise.resolve(clone(row));
	}

	// Applies the update to a copy first, so a duplicate key leaves the stored
	// document as it was.
	updateOne(filter: Doc, update: Doc) {
		const doc = this.docs.find((row) => matchesFilter(row, filter));
		if (!doc) {
			return Promise.resolve({ matchedCount: 0 });
		}
		const next = clone(doc);
		applyUpdate(next, clone(update));
		this.assertUnique(next, doc._id);
		for (const key of Object.keys(doc)) {
			delete doc[key];
		}
		Object.assign(doc, next);
		return Promise.resolve({ matchedCount: 1 });
	}
}
