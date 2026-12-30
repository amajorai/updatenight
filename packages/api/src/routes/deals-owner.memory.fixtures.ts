// How the in-memory models of the deals-owner tests read a filter and an
// update, and the budget counters behind public write admission.

export type Row = Record<string, unknown>;

function same(left: unknown, right: unknown): boolean {
	if (left instanceof Date && right instanceof Date) {
		return left.getTime() === right.getTime();
	}
	if (typeof left === "boolean" || typeof right === "boolean") {
		return left === right;
	}
	return String(left) === String(right);
}

function meets(value: unknown, condition: unknown): boolean {
	if (
		!condition ||
		typeof condition !== "object" ||
		condition instanceof Date ||
		Array.isArray(condition)
	) {
		return same(value, condition);
	}
	const ops = condition as {
		$exists?: boolean;
		$gt?: Date;
		$in?: unknown[];
		$ne?: unknown;
	};
	if ("$exists" in ops && (value !== undefined) !== ops.$exists) {
		return false;
	}
	if ("$ne" in ops && value !== undefined && same(value, ops.$ne)) {
		return false;
	}
	if (ops.$in && !ops.$in.some((item) => same(value, item))) {
		return false;
	}
	if (ops.$gt && !(value instanceof Date && value > ops.$gt)) {
		return false;
	}
	return true;
}

export function matches(row: Row, filter: Row): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		if (key === "$or") {
			return (condition as Row[]).some((option) => matches(row, option));
		}
		return meets(row[key], condition);
	});
}

export function applyUpdate(row: Row, update: Row): void {
	Object.assign(row, (update.$set as Row | undefined) ?? {});
	for (const [field, value] of Object.entries(
		(update.$max as Row | undefined) ?? {}
	)) {
		const current = row[field];
		if (!(current instanceof Date) || current < (value as Date)) {
			row[field] = value;
		}
	}
}

// Like a Mongoose query: it can be awaited as it is, or after select and
// lean.
export function query<T>(read: () => T) {
	const chain: Promise<T> & {
		lean: () => Promise<T>;
		select: () => typeof chain;
	} = Object.assign(Promise.resolve(read()), {
		select: () => chain,
		lean: () => Promise.resolve(read()),
	});
	return chain;
}

// The Mongo budget counters behind public write admission, with the same
// outcome as the real collection: an update of a full counter matches
// nothing, and an upsert on it fails as a duplicate key.
export const budgets = new Map<string, number>();
export const budgetCollection = {
	createIndex: async () => "index",
	updateOne: (
		filter: { _id: string; count: { $gt?: number; $lt?: number } },
		update: { $inc: { count: number } },
		options?: { upsert?: boolean }
	) => {
		const current = budgets.get(filter._id);
		const limit = filter.count.$lt;
		if (limit === undefined) {
			if (current && current > 0) {
				budgets.set(filter._id, current + update.$inc.count);
			}
			return Promise.resolve({ modifiedCount: 1, upsertedCount: 0 });
		}
		if (current === undefined) {
			if (!options?.upsert) {
				return Promise.resolve({ modifiedCount: 0, upsertedCount: 0 });
			}
			budgets.set(filter._id, 1);
			return Promise.resolve({ modifiedCount: 0, upsertedCount: 1 });
		}
		if (current < limit) {
			budgets.set(filter._id, current + 1);
			return Promise.resolve({ modifiedCount: 1, upsertedCount: 0 });
		}
		if (options?.upsert) {
			return Promise.reject(Object.assign(new Error("dup"), { code: 11_000 }));
		}
		return Promise.resolve({ modifiedCount: 0, upsertedCount: 0 });
	},
};
