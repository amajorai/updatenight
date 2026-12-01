import type { Model, SortOrder } from "mongoose";

/** The page of a list that a query string asks for (page counts from 1). */
export interface PageQuery {
	limit: number;
	page: number;
}

/** One page of a list as the API answers it. */
export interface Page<T> {
	items: T[];
	limit: number;
	page: number;
	total: number;
}

/** Rows to skip before the asked page. */
export function pageSkip({ limit, page }: PageQuery): number {
	return (page - 1) * limit;
}

/**
 * One page of the `model` rows matching `filter` in `sort` order, as lean
 * records, with the count of every matching row.
 */
export async function findPage<T>(
	// biome-ignore lint/suspicious/noExplicitAny: any model of @updatenight/db
	model: Model<any>,
	filter: Record<string, unknown>,
	sort: Record<string, SortOrder>,
	query: PageQuery
): Promise<Page<T>> {
	const [items, total] = await Promise.all([
		model
			.find(filter)
			.sort(sort)
			.skip(pageSkip(query))
			.limit(query.limit)
			.lean<T[]>(),
		model.countDocuments(filter),
	]);
	return { items, limit: query.limit, page: query.page, total };
}
