import { fakeQuery } from "@updatenight/db/testing/fake-query";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
	type SortSpec,
	sortRows,
	valueAtPath,
} from "@updatenight/db/testing/memory-mongo";

// An in-memory stand-in for a mongoose model, for route tests that follow a
// record through several writes (a thread's replies and counts). Filters and
// updates follow MongoDB through the shared memory-mongo helper; ids are
// 24-hex strings, so the routes' ObjectId checks pass.

let idSequence = 0;

/** A fresh 24-hex id, unique across every memory model of the test run. */
export function memoryId(): string {
	idSequence += 1;
	return idSequence.toString(16).padStart(24, "0");
}

function copy<T>(value: T): T {
	return structuredClone(value);
}

type Stage = Record<string, unknown>;

function groupKeyOf(row: Doc, spec: unknown): unknown {
	if (typeof spec === "string" && spec.startsWith("$")) {
		return valueAtPath(row, spec.slice(1));
	}
	if (spec && typeof spec === "object") {
		if ("$dateToString" in spec) {
			// Only the UTC day, "%Y-%m-%d".
			const { date } = spec.$dateToString as { date: string };
			const value = groupKeyOf(row, date);
			return value instanceof Date ? value.toISOString().slice(0, 10) : null;
		}
		return Object.fromEntries(
			Object.entries(spec as Doc).map(([key, path]) => [
				key,
				groupKeyOf(row, path),
			])
		);
	}
	return spec;
}

/** A $group stage whose other fields all add up ({ $sum: ... }). */
function groupRows(rows: Doc[], stage: Doc): Doc[] {
	const { _id: spec, ...counts } = stage;
	const groups = new Map<string, Doc>();
	for (const row of rows) {
		const key = groupKeyOf(row, spec);
		const name = JSON.stringify(key);
		const group = groups.get(name) ?? { _id: key };
		for (const field of Object.keys(counts)) {
			const { $sum: added } = counts[field] as Doc;
			group[field] =
				Number(group[field] ?? 0) + Number(expressionValue(row, added));
		}
		groups.set(name, group);
	}
	return [...groups.values()];
}

/** The few expressions taken here: a path, $size, $ifNull, $cond and $add. */
function expressionValue(row: Doc, expression: unknown): unknown {
	if (typeof expression === "string" && expression.startsWith("$")) {
		return valueAtPath(row, expression.slice(1));
	}
	if (expression && typeof expression === "object") {
		const spec = expression as Doc;
		if ("$size" in spec) {
			const list = expressionValue(row, spec.$size);
			return Array.isArray(list) ? list.length : 0;
		}
		if ("$ifNull" in spec) {
			const [value, fallback] = spec.$ifNull as unknown[];
			return expressionValue(row, value) ?? expressionValue(row, fallback);
		}
		if ("$cond" in spec) {
			const [test, yes, no] = spec.$cond as unknown[];
			return expressionValue(row, expressionValue(row, test) ? yes : no);
		}
		if ("$add" in spec) {
			return (spec.$add as unknown[]).reduce<number>(
				(sum, part) => sum + Number(expressionValue(row, part)),
				0
			);
		}
	}
	return expression;
}

/**
 * $match, $group (with $sum), $addFields, $unwind, $sort, $skip and $limit,
 * with the expressions of `expressionValue`.
 */
function runPipeline(rows: Doc[], pipeline: Stage[]): Doc[] {
	let out = rows.map(copy);
	for (const stage of pipeline) {
		if (stage.$match) {
			out = out.filter((row) => matchesFilter(row, stage.$match));
		} else if (stage.$group) {
			out = groupRows(out, stage.$group as Doc);
		} else if (stage.$addFields) {
			const fields = Object.entries(stage.$addFields as Doc);
			out = out.map((row) => ({
				...row,
				...Object.fromEntries(
					fields.map(([key, expression]) => [
						key,
						expressionValue(row, expression),
					])
				),
			}));
		} else if (typeof stage.$unwind === "string") {
			const field = stage.$unwind.slice(1);
			out = out.flatMap((row) => {
				const values = row[field];
				return Array.isArray(values)
					? values.map((value) => ({ ...row, [field]: value }))
					: [];
			});
		} else if (stage.$sort) {
			out = sortRows(out, stage.$sort as SortSpec);
		} else if (typeof stage.$skip === "number") {
			out = out.slice(stage.$skip);
		} else if (typeof stage.$limit === "number") {
			out = out.slice(0, stage.$limit);
		} else {
			throw new Error(`memory-model: unsupported stage ${Object.keys(stage)}`);
		}
	}
	return out;
}

export interface MemoryModel {
	rows: Doc[];
	[method: string]: unknown;
}

/**
 * A model over `rows`. `defaults` fill the fields a mongoose schema would
 * default on create.
 */
export function memoryModel(rows: Doc[], defaults: Doc = {}) {
	const matching = (filter: unknown) =>
		rows.filter((row) => matchesFilter(row, filter));
	const byId = (id: unknown) => ({ _id: String(id) });
	const updateFirst = (filter: unknown, update: unknown, upsert = false) => {
		const row = matching(filter)[0];
		if (row) {
			applyUpdate(row, update);
			return row;
		}
		if (!upsert) {
			return null;
		}
		const created: Doc = { _id: memoryId(), ...copy(defaults) };
		for (const [key, value] of Object.entries(filter as Doc)) {
			if (!key.startsWith("$")) {
				created[key] = value;
			}
		}
		applyUpdate(created, update, true);
		rows.push(created);
		return created;
	};
	return {
		rows,
		aggregate: (pipeline: Stage[]) =>
			Promise.resolve(runPipeline(rows, pipeline)),
		countDocuments: (filter: unknown) =>
			Promise.resolve(matching(filter).length),
		create: (doc: Doc) => {
			const now = new Date();
			const row: Doc = {
				_id: memoryId(),
				createdAt: now,
				updatedAt: now,
				...copy(defaults),
				...Object.fromEntries(
					Object.entries(doc).filter(([, value]) => value !== undefined)
				),
			};
			rows.push(row);
			return Promise.resolve({ ...copy(row), toObject: () => copy(row) });
		},
		deleteMany: (filter: unknown) => {
			const found = matching(filter);
			for (const row of found) {
				rows.splice(rows.indexOf(row), 1);
			}
			return Promise.resolve({ deletedCount: found.length });
		},
		deleteOne: (filter: unknown) => {
			const row = matching(filter)[0];
			if (row) {
				rows.splice(rows.indexOf(row), 1);
			}
			return Promise.resolve({ deletedCount: row ? 1 : 0 });
		},
		distinct: (field: string, filter: unknown) =>
			Promise.resolve([
				...new Set(matching(filter).map((row) => valueAtPath(row, field))),
			]),
		exists: (filter: unknown) => {
			const row = matching(filter)[0];
			return Promise.resolve(row ? { _id: row._id } : null);
		},
		find: (filter: unknown) =>
			fakeQuery((log) => {
				let out = matching(filter);
				if (log.sort) {
					out = sortRows(out, log.sort);
				}
				out = out.slice(log.skip ?? 0);
				if (log.limit !== undefined) {
					out = out.slice(0, log.limit);
				}
				return out.map(copy);
			}),
		findById: (id: unknown) =>
			fakeQuery(() => {
				const row = matching(byId(id))[0];
				return row ? copy(row) : null;
			}),
		findByIdAndUpdate: (id: unknown, update: unknown) =>
			fakeQuery(() => {
				const row = updateFirst(byId(id), update);
				return row ? copy(row) : null;
			}),
		findOne: (filter: unknown) =>
			fakeQuery(() => {
				const row = matching(filter)[0];
				return row ? copy(row) : null;
			}),
		findOneAndUpdate: (
			filter: unknown,
			update: unknown,
			options: { new?: boolean; upsert?: boolean } = {}
		) =>
			fakeQuery(() => {
				const before = matching(filter)[0];
				const old = before ? copy(before) : null;
				const row = updateFirst(filter, update, options.upsert);
				if (!row) {
					return null;
				}
				return options.new ? copy(row) : old;
			}),
		updateMany: (filter: unknown, update: unknown) => {
			const found = matching(filter);
			for (const row of found) {
				applyUpdate(row, update);
			}
			return Promise.resolve({
				matchedCount: found.length,
				modifiedCount: found.length,
			});
		},
		updateOne: (
			filter: unknown,
			update: unknown,
			options: { upsert?: boolean } = {}
		) => {
			const existed = matching(filter).length > 0;
			const row = updateFirst(filter, update, options.upsert);
			return Promise.resolve({
				matchedCount: existed ? 1 : 0,
				modifiedCount: existed ? 1 : 0,
				upsertedCount: !existed && row ? 1 : 0,
			});
		},
	};
}
