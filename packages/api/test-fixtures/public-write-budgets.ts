// In-memory stand-in for the `public_write_budgets` collection that
// lib/public-writes.ts reserves from. It follows the two MongoDB behaviors
// the budget code relies on: a conditional `$inc` only changes a counter that
// matches the filter, and an upsert on an existing `_id` that does not match
// the filter fails with a duplicate key error.

interface BudgetFilter {
	_id: string;
	count?: { $gt?: number; $lt?: number };
}

export function fakeBudgetDatabase() {
	const counts = new Map<string, number>();
	const budgets = {
		createIndex: async () => "index",
		updateOne: async (
			filter: BudgetFilter,
			update: { $inc: { count: number } },
			options?: { upsert?: boolean }
		) => {
			await Promise.resolve();
			const current = counts.get(filter._id);
			const matches =
				current !== undefined &&
				(filter.count?.$lt === undefined || current < filter.count.$lt) &&
				(filter.count?.$gt === undefined || current > filter.count.$gt);
			if (matches) {
				counts.set(filter._id, current + update.$inc.count);
				return { modifiedCount: 1, upsertedCount: 0 };
			}
			if (options?.upsert) {
				if (current !== undefined) {
					throw Object.assign(new Error("E11000 duplicate key error"), {
						code: 11_000,
					});
				}
				counts.set(filter._id, update.$inc.count);
				return { modifiedCount: 0, upsertedCount: 1 };
			}
			return { modifiedCount: 0, upsertedCount: 0 };
		},
	};
	const day = () => Math.floor(Date.now() / 86_400_000);
	return {
		// The pieces of `@updatenight/db` that the budget code imports.
		connectMongo: async () => ({
			connection: {
				getClient: () => ({ db: () => ({ collection: () => budgets }) }),
			},
		}),
		View: { collection: { createIndex: async () => "index" } },
		counts,
		// Reservations of today's global budget for one kind of write.
		globalCount: (kind: string) => counts.get(`${kind}:global:${day()}`) ?? 0,
		setGlobalCount: (kind: string, value: number) =>
			counts.set(`${kind}:global:${day()}`, value),
		reset: () => counts.clear(),
	};
}
