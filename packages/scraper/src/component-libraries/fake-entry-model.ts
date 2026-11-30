/**
 * An in-memory stand-in for the Entry model with the query subset the
 * component sync and the GitHub watch use. Tests only.
 */

type Doc = Record<string, unknown>;

function getPath(doc: Doc, path: string): unknown {
	let value: unknown = doc;
	for (const part of path.split(".")) {
		value = (value as Doc | undefined)?.[part];
	}
	return value;
}

function same(a: unknown, b: unknown): boolean {
	if (a instanceof Date && b instanceof Date) {
		return a.getTime() === b.getTime();
	}
	return a === b || (a != null && b != null && String(a) === String(b));
}

function matchesCondition(value: unknown, condition: unknown): boolean {
	// As in MongoDB, { field: null } matches a missing field too.
	if (condition === null) {
		return value == null;
	}
	if (condition instanceof RegExp) {
		return typeof value === "string" && condition.test(value);
	}
	if (
		condition &&
		typeof condition === "object" &&
		!(condition instanceof Date)
	) {
		const ops = condition as Doc;
		const keys = Object.keys(ops);
		if (keys.length > 0 && keys.every((key) => key.startsWith("$"))) {
			return keys.every((op) => {
				const operand = ops[op];
				switch (op) {
					case "$ne":
						return !same(value, operand);
					case "$exists":
						return (value !== undefined) === operand;
					case "$in":
						return (operand as unknown[]).some((item) => same(value, item));
					case "$lte":
						return (
							value instanceof Date &&
							value.getTime() <= (operand as Date).getTime()
						);
					case "$lt":
						return (
							value instanceof Date &&
							value.getTime() < (operand as Date).getTime()
						);
					case "$not":
						return !matchesCondition(value, operand);
					case "$regex":
						return (
							typeof value === "string" &&
							new RegExp(
								operand as string,
								(ops.$options as string) ?? ""
							).test(value)
						);
					case "$options":
						return true;
					default:
						throw new Error(`fake model: unsupported operator ${op}`);
				}
			});
		}
	}
	return same(value, condition);
}

export function matches(doc: Doc, filter: Doc): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		if (key === "$or") {
			return (condition as Doc[]).some((sub) => matches(doc, sub));
		}
		return matchesCondition(getPath(doc, key), condition);
	});
}

const clone = <T>(value: T): T => structuredClone(value);

function sortValue(value: unknown): unknown {
	return value instanceof Date
		? value.getTime()
		: (value ?? Number.NEGATIVE_INFINITY);
}

function compareRows(
	a: Doc,
	b: Doc,
	entries: readonly [string, number][]
): number {
	for (const [key, direction] of entries) {
		const l = sortValue(getPath(a, key)) as number;
		const r = sortValue(getPath(b, key)) as number;
		if (l < r) {
			return -direction;
		}
		if (l > r) {
			return direction;
		}
	}
	return 0;
}

class FakeQuery {
	private limitValue?: number;
	private sortValue?: Record<string, number>;
	private readonly rows: () => Doc[];

	constructor(rows: () => Doc[]) {
		this.rows = rows;
	}
	select(_fields: string) {
		return this;
	}
	sort(value: Record<string, number>) {
		this.sortValue = value;
		return this;
	}
	limit(value: number) {
		this.limitValue = value;
		return this;
	}
	lean(): Promise<Doc[]> {
		let rows = this.rows().map(clone);
		if (this.sortValue) {
			const entries = Object.entries(this.sortValue);
			rows = rows.sort((a, b) => compareRows(a, b, entries));
		}
		return Promise.resolve(
			this.limitValue ? rows.slice(0, this.limitValue) : rows
		);
	}
}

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
		return new FakeQuery(() => this.docs.filter((doc) => matches(doc, filter)));
	}

	findOne(filter: Doc) {
		const found = () => this.docs.find((doc) => matches(doc, filter));
		const result = { lean: async () => (found() ? clone(found()) : null) };
		return { ...result, select: () => result };
	}

	findById(id: unknown) {
		return this.findOne({ _id: id });
	}

	private assertUnique(doc: Doc, ignoreId?: unknown) {
		for (const other of this.docs) {
			if (ignoreId !== undefined && same(other._id, ignoreId)) {
				continue;
			}
			const slugClash =
				same(other.kind, doc.kind) && same(other.slug, doc.slug);
			const componentClash =
				doc.kind === "component" &&
				other.kind === "component" &&
				doc.parentLibraryId !== undefined &&
				same(other.parentLibraryId, doc.parentLibraryId) &&
				same(other.componentSlug, doc.componentSlug);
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

	updateOne(filter: Doc, update: { $set?: Doc; $unset?: Doc }) {
		const doc = this.docs.find((row) => matches(row, filter));
		if (!doc) {
			return Promise.resolve({ matchedCount: 0 });
		}
		const next = { ...doc, ...clone(update.$set ?? {}) };
		for (const key of Object.keys(update.$unset ?? {})) {
			delete next[key];
		}
		this.assertUnique(next, doc._id);
		Object.assign(doc, next);
		for (const key of Object.keys(update.$unset ?? {})) {
			delete doc[key];
		}
		return Promise.resolve({ matchedCount: 1 });
	}
}
