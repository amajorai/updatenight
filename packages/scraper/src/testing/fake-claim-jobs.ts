/**
 * A ScrapeJob stand-in with the unique index on `claim`: a second job with
 * the same claim is refused the way MongoDB refuses it. Filters and updates
 * follow MongoDB through the shared memory-mongo helper. Tests only.
 */
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
} from "@updatenight/db/testing/memory-mongo";

export class FakeClaimJobs {
	readonly docs: Doc[] = [];
	private nextId = 1;

	/** Stores a job as an earlier run left it. */
	seed(fields: Doc): Doc {
		const doc: Doc = { _id: `job${this.nextId++}`, errors: [], ...fields };
		Object.defineProperties(doc, {
			markModified: { value: () => undefined },
			save: { value: () => Promise.resolve(doc) },
		});
		this.docs.push(doc);
		return doc;
	}

	async create(fields: Doc): Promise<Doc> {
		await Promise.resolve();
		if (fields.claim && this.docs.some((doc) => doc.claim === fields.claim)) {
			throw Object.assign(new Error("E11000 duplicate key"), { code: 11_000 });
		}
		return this.seed(fields);
	}

	findById(id: string) {
		return Promise.resolve(this.docs.find((doc) => doc._id === id) ?? null);
	}

	findOne(filter: Doc) {
		return fakeQuery(
			() => this.docs.find((doc) => matchesFilter(doc, filter)) ?? null
		);
	}

	updateMany(filter: Doc, update: Doc) {
		for (const doc of this.docs) {
			if (matchesFilter(doc, filter)) {
				applyUpdate(doc, update);
			}
		}
		return Promise.resolve();
	}

	updateOne(filter: Doc, update: Doc) {
		const doc = this.docs.find((row) => matchesFilter(row, filter));
		if (doc) {
			applyUpdate(doc, update);
		}
		return Promise.resolve({ matchedCount: doc ? 1 : 0 });
	}
}
