/**
 * A ScrapeJob stand-in for the bulk stages: documents with save() and
 * markModified(), and a plain copy of the document recorded on every save.
 * Tests only.
 */

type Doc = Record<string, unknown>;

export class FakeScrapeJobModel {
	readonly docs = new Map<string, Doc>();
	readonly saves: Doc[] = [];
	private nextId = 1;

	private wrap(id: string, fields: Doc): Doc {
		const doc: Doc = { _id: id, ...fields };
		doc.save = () => {
			const { save: _save, markModified: _mark, ...plain } = doc;
			this.saves.push(structuredClone(plain));
			return Promise.resolve(doc);
		};
		doc.markModified = () => undefined;
		this.docs.set(id, doc);
		return doc;
	}

	create(fields: Doc) {
		return Promise.resolve(this.wrap(`job${this.nextId++}`, fields));
	}

	findById(id: string) {
		return Promise.resolve(this.docs.get(id) ?? null);
	}

	// A stored job with the id `id`, as an earlier run left it.
	seed(id: string, fields: Doc) {
		return this.wrap(id, fields);
	}
}
