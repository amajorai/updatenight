import { mock } from "bun:test";
import {
	matchesFilter,
	pickFields,
	sortRows,
} from "@updatenight/db/testing/memory-mongo";

// Shared stand-ins of deals.test.ts: an in-memory Campaign, Deal, Entry and
// Brand store. The test file registers resetDealsFixtures as its beforeEach
// hook.

export type Row = Record<string, unknown> & { _id: string };
export type Filter = Record<string, unknown>;

// Runs the stages publicDealPipeline builds, in order.
function runPipeline(rows: Row[], pipeline: Filter[]): Row[] {
	let out = rows.map((row) => ({ ...row }));
	for (const stage of pipeline) {
		if (stage.$match) {
			out = out.filter((row) => matchesFilter(row, stage.$match));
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
			out = sortRows(out, stage.$sort as Record<string, 1 | -1>);
		} else if (typeof stage.$skip === "number") {
			out = out.slice(stage.$skip);
		} else if (typeof stage.$limit === "number") {
			out = out.slice(0, stage.$limit);
		} else if (stage.$project) {
			const fields = Object.keys(stage.$project as Filter);
			out = out.map((row) => pickFields(row, fields) as Row);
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
	return (filter: Filter) => {
		reads.push(filter);
		const query = {
			select: () => query,
			lean: () =>
				Promise.resolve(rows().filter((row) => matchesFilter(row, filter))),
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
				sortRows(
					campaignRows.filter((row) => matchesFilter(row, filter)),
					{ startsAt: 1 }
				)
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
			Promise.resolve(
				campaignRows.find((row) => matchesFilter(row, filter)) ?? null
			),
	},
	Deal: {
		aggregate: (pipeline: Filter[]) =>
			Promise.resolve(runPipeline(stubs.dealRows, pipeline)),
		findOne: (filter: Filter) => {
			dealFindOnes.push(filter);
			let fields = "";
			const query = {
				select: (select: string) => {
					fields = select;
					return query;
				},
				lean: () => {
					const row = stubs.dealRows.find((item) => matchesFilter(item, filter));
					return Promise.resolve(row ? pickFields(row, fields) : null);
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
