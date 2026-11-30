import { mock } from "bun:test";

// Shared stand-ins of deals.test.ts: an in-memory Campaign, Deal, Entry and
// Brand store. The test file registers resetDealsFixtures as its beforeEach
// hook.

export type Row = Record<string, unknown> & { _id: string };
export type Filter = Record<string, unknown>;

// A small evaluator for the filters the deals routes build: equality,
// $in on scalars and arrays, $gt on dates.
function matches(row: Row, filter: Filter): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		const value = row[key];
		if (
			condition &&
			typeof condition === "object" &&
			!(condition instanceof Date) &&
			!Array.isArray(condition)
		) {
			const ops = condition as { $gt?: Date; $in?: unknown[] };
			if (ops.$in) {
				const values = Array.isArray(value) ? value : [value];
				if (!values.some((item) => ops.$in?.includes(item))) {
					return false;
				}
			}
			if (ops.$gt && !(value instanceof Date && value > ops.$gt)) {
				return false;
			}
			return true;
		}
		return value === condition;
	});
}

// Runs the stages publicDealPipeline builds, in order.
function runPipeline(rows: Row[], pipeline: Filter[]): Row[] {
	let out = rows.map((row) => ({ ...row }));
	for (const stage of pipeline) {
		if (stage.$match) {
			out = out.filter((row) => matches(row, stage.$match as Filter));
		} else if (stage.$addFields) {
			// featuredRank: $indexOfArray of the tier, unknown tiers last.
			const { vars, in: choose } = (
				stage.$addFields as {
					featuredRank: {
						$let: {
							vars: { rank: { $indexOfArray: [string[], string] } };
							in: { $cond: [unknown, number, string] };
						};
					};
				}
			).featuredRank.$let;
			const order = vars.rank.$indexOfArray[0];
			const fallback = choose.$cond[1];
			out = out.map((row) => {
				const rank = order.indexOf(row.featured as string);
				return { ...row, featuredRank: rank < 0 ? fallback : rank };
			});
		} else if (stage.$sort) {
			const keys = Object.entries(stage.$sort as Record<string, 1 | -1>);
			// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: test stand-in, moved out of a test file
			out.sort((a, b) => {
				for (const [key, direction] of keys) {
					const left = a[key] instanceof Date ? +a[key] : (a[key] ?? 0);
					const right = b[key] instanceof Date ? +b[key] : (b[key] ?? 0);
					if (left < right) {
						return -direction;
					}
					if (left > right) {
						return direction;
					}
				}
				return 0;
			});
		} else if (typeof stage.$skip === "number") {
			out = out.slice(stage.$skip);
		} else if (typeof stage.$limit === "number") {
			out = out.slice(0, stage.$limit);
		} else if (stage.$project) {
			const fields = Object.keys(stage.$project as Filter);
			out = out.map((row) => {
				const projected: Row = { _id: row._id };
				for (const field of fields) {
					if (field in row) {
						projected[field] = row[field];
					}
				}
				return projected;
			});
		}
	}
	return out;
}

export const NOW = Date.now();
export const DAY = 86_400_000;
export const at = (days: number) => new Date(NOW + days * DAY);

let campaignRows: Row[] = [];
// Rows a test may set. resetDealsFixtures empties them before each test.
export const stubs = {
	dealRows: [] as Row[],
	entryRows: [] as Row[],
	brandRows: [] as Row[],
};
export const dealUpdates: { filter: Filter; update: Filter }[] = [];
export const entryReads: Filter[] = [];
export const brandReads: Filter[] = [];
export const dealFindOnes: Filter[] = [];

function idQuery(rows: () => Row[], reads: Filter[]) {
	return (filter: { _id: { $in: string[] }; status?: string }) => {
		reads.push(filter);
		const query = {
			select: () => query,
			lean: () =>
				Promise.resolve(
					rows().filter(
						(row) =>
							filter._id.$in.includes(row._id) &&
							(filter.status === undefined || row.status === filter.status)
					)
				),
		};
		return query;
	};
}

function campaignQuery(filter: Filter) {
	const query = {
		select: () => query,
		sort: () => query,
		lean: () =>
			Promise.resolve(
				campaignRows
					.filter((row) => matches(row, filter))
					.sort((a, b) => +(a.startsAt as Date) - +(b.startsAt as Date))
			),
	};
	return query;
}

mock.module("@updatenight/db", () => ({
	Brand: { find: idQuery(() => stubs.brandRows, brandReads) },
	Entry: { find: idQuery(() => stubs.entryRows, entryReads) },
	Campaign: {
		find: campaignQuery,
		exists: (filter: Filter) =>
			Promise.resolve(campaignRows.find((row) => matches(row, filter)) ?? null),
	},
	Deal: {
		aggregate: (pipeline: Filter[]) =>
			Promise.resolve(runPipeline(stubs.dealRows, pipeline)),
		findOne: (filter: Filter) => {
			dealFindOnes.push(filter);
			let fields: string[] = [];
			const query = {
				select: (select: string) => {
					fields = select.split(" ");
					return query;
				},
				lean: () => {
					const row = stubs.dealRows.find((item) => matches(item, filter));
					if (!row) {
						return Promise.resolve(null);
					}
					const projected: Row = { _id: row._id };
					for (const field of fields) {
						if (field in row) {
							projected[field] = row[field];
						}
					}
					return Promise.resolve(projected);
				},
			};
			return query;
		},
		updateOne: (filter: Filter, update: Filter) => {
			dealUpdates.push({ filter, update });
			return Promise.resolve({ modifiedCount: 1 });
		},
	},
}));

export const { campaigns, deals } = await import("./deals.ts");

export const OPEN = "a00000000000000000000001";
export const UPCOMING = "a00000000000000000000002";
export const CLOSED = "a00000000000000000000003";
export const ENDED = "a00000000000000000000004";

export function deal(id: string, fields: Partial<Row>): Row {
	return {
		_id: id,
		campaignId: OPEN,
		merchantName: `Merchant ${id}`,
		merchantUrl: `https://${id}.example/`,
		dealUrl: `https://${id}.example/deal`,
		kind: "software",
		countries: ["SG"],
		headline: `Deal ${id}`,
		startsAt: at(-5),
		endsAt: at(5),
		status: "published",
		featured: "none",
		source: "scraped",
		sourcePageUrl: "https://source.example/page",
		clicks: 7,
		createdAt: at(-3),
		publishedAt: at(-3),
		...fields,
	};
}

export function resetDealsFixtures() {
	campaignRows = [
		{
			_id: UPCOMING,
			slug: "bfcm-2027",
			status: "upcoming",
			startsAt: at(300),
			endsAt: at(304),
		},
		{
			_id: OPEN,
			slug: "12-12-2026",
			status: "open",
			startsAt: at(10),
			endsAt: at(11),
		},
		{
			_id: CLOSED,
			slug: "closed-by-admin",
			status: "closed",
			startsAt: at(1),
			endsAt: at(20),
		},
		{
			_id: ENDED,
			slug: "ended-not-yet-closed",
			status: "open",
			startsAt: at(-10),
			endsAt: at(-1),
		},
	];
	stubs.dealRows = [];
	stubs.entryRows = [];
	stubs.brandRows = [];
	dealUpdates.length = 0;
	entryReads.length = 0;
	brandReads.length = 0;
	dealFindOnes.length = 0;
}

export async function list(query: string) {
	const response = await deals.request(`/${query}`);
	return {
		status: response.status,
		body: (await response.json()) as {
			deals: Row[];
			nextCursor?: string;
			error?: string;
		},
	};
}

export const ids = (rows: Row[]) => rows.map((row) => row._id);
