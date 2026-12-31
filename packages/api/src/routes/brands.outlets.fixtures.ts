import { mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import {
	applyUpdate,
	matchesFilter,
	pickFields,
	sortRows,
} from "@updatenight/db/testing/memory-mongo";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// The stand-ins of brands.outlets.test.ts: publishers, news stories and
// entries kept in arrays that answer queries the way MongoDB does, behind
// the real role guard. Nothing here touches a database.

export type Row = Record<string, unknown>;

export const db = {
	brands: [] as Row[],
	entries: [] as Row[],
	stories: [] as Row[],
};
// Every model call in the order it ran, as "Model.method".
export let calls: { args: unknown[]; name: string }[] = [];
// Set to make the next write to the news stories fail.
export const failures = { unlink: undefined as Error | undefined };
export let viewer: AppEnv["Variables"]["user"] = null;

export function signInAs(user: AppEnv["Variables"]["user"]): void {
	viewer = user;
}

export function callsOf(name: string): unknown[][] {
	return calls.filter((call) => call.name === name).map((call) => call.args);
}

function record(name: string, ...args: unknown[]): void {
	calls.push({ name, args });
}

// The filter the outlets list asks with, which memory-mongo does not know.
function isOutletFilter(filter: Row): boolean {
	return JSON.stringify(filter) === '{"outletKey":{"$type":"string"}}';
}

function brandsMatching(filter: Row): Row[] {
	return db.brands.filter((brand) =>
		isOutletFilter(filter)
			? typeof brand.outletKey === "string"
			: matchesFilter(brand, filter)
	);
}

// A mongoose select: "a b" keeps those fields, "-a -b" drops them.
function selected(row: Row, select?: string): Row {
	if (!select) {
		return { ...row };
	}
	if (!select.startsWith("-")) {
		return pickFields(row, select);
	}
	const dropped = select.split(" ").map((field) => field.slice(1));
	return Object.fromEntries(
		Object.entries(row).filter(([field]) => !dropped.includes(field))
	);
}

function answered(rows: Row[], log: QueryLog): Row[] {
	const sorted = log.sort ? sortRows(rows, log.sort) : rows;
	const from = log.skip ?? 0;
	return sorted
		.slice(from, log.limit ? from + log.limit : undefined)
		.map((row) => selected(row, log.select));
}

const Brand = {
	deleteOne: mock((filter: Row) => {
		record("Brand.deleteOne", filter);
		const before = db.brands.length;
		db.brands = db.brands.filter((brand) => !matchesFilter(brand, filter));
		return Promise.resolve({ deletedCount: before - db.brands.length });
	}),
	find: mock((filter: Row = {}) => {
		const log: QueryLog = {};
		record("Brand.find", filter, log);
		return fakeQuery(() => answered(brandsMatching(filter), log), log);
	}),
	findById: mock((id: string) => {
		const log: QueryLog = {};
		record("Brand.findById", id, log);
		return fakeQuery(
			() => answered(brandsMatching({ _id: id }), log)[0] ?? null,
			log
		);
	}),
	findOne: mock((filter: Row) => {
		const log: QueryLog = {};
		record("Brand.findOne", filter, log);
		return fakeQuery(
			() => answered(brandsMatching(filter), log)[0] ?? null,
			log
		);
	}),
};

const News = {
	aggregate: mock((pipeline: Row[]) => {
		record("News.aggregate", pipeline);
		const counts = new Map<string, number>();
		for (const story of db.stories) {
			if (matchesFilter(story, pipeline[0]?.$match)) {
				const brandId = String(story.brandId);
				counts.set(brandId, (counts.get(brandId) ?? 0) + 1);
			}
		}
		return Promise.resolve([...counts].map(([_id, count]) => ({ _id, count })));
	}),
	countDocuments: mock((filter: Row) => {
		record("News.countDocuments", filter);
		return Promise.resolve(
			db.stories.filter((story) => matchesFilter(story, filter)).length
		);
	}),
	find: mock((filter: Row) => {
		const log: QueryLog = {};
		record("News.find", filter, log);
		return fakeQuery(
			() =>
				answered(
					db.stories.filter((story) => matchesFilter(story, filter)),
					log
				),
			log
		);
	}),
	updateMany: mock((filter: Row, update: Row) => {
		record("News.updateMany", filter, update);
		if (failures.unlink) {
			return Promise.reject(failures.unlink);
		}
		const matched = db.stories.filter((story) => matchesFilter(story, filter));
		for (const story of matched) {
			applyUpdate(story, update);
		}
		return Promise.resolve({ modifiedCount: matched.length });
	}),
};

const Entry = {
	countDocuments: mock((filter: Row) => {
		record("Entry.countDocuments", filter);
		return Promise.resolve(
			db.entries.filter((entry) => matchesFilter(entry, filter)).length
		);
	}),
	find: mock((filter: Row) => {
		const log: QueryLog = {};
		record("Entry.find", filter, log);
		return fakeQuery(
			() =>
				answered(
					db.entries.filter((entry) => matchesFilter(entry, filter)),
					log
				),
			log
		);
	}),
	updateMany: mock((filter: Row, update: Row) => {
		record("Entry.updateMany", filter, update);
		const matched = db.entries.filter((entry) => matchesFilter(entry, filter));
		for (const entry of matched) {
			applyUpdate(entry, update);
		}
		return Promise.resolve({ modifiedCount: matched.length });
	}),
};

mock.module("@updatenight/db", () => ({
	Brand,
	// The team of every claimed publisher is still there.
	client: {
		db: () => ({
			collection: () => ({ findOne: () => Promise.resolve({ _id: "team" }) }),
		}),
	},
	connectMongo: () => Promise.resolve(),
	Entry,
	News,
}));

const { brands } = await import("./brands.ts");
const app = appWithViewer("/brands", brands, () => viewer);

export function send(method: string, path: string, body?: unknown) {
	return app.request(`/brands${path}`, jsonInit(method, body));
}

// NoInfer: the type of the answer is named by the caller or unknown, never
// guessed from what a test compares it with.
export async function getJson<T = unknown>(path: string): Promise<NoInfer<T>> {
	const response = await send("GET", path);
	if (response.status !== 200) {
		throw new Error(`GET ${path} answered ${response.status}`);
	}
	return (await response.json()) as T;
}

const DAY = 86_400_000;

function story(
	id: string,
	brandId: string | undefined,
	daysAgo: number,
	status = "published"
): Row {
	return {
		_id: id,
		...(brandId ? { brandId } : {}),
		postedAt: new Date(Date.UTC(2026, 11, 1) - daysAgo * DAY),
		sourceName: "Source",
		sourceUrl: `https://example.test/${id}`,
		status,
		// Never in a list answer: only the list fields are read.
		aiModel: "internal-model",
		summary: `Summary of ${id}`,
		title: `Title of ${id}`,
	};
}

// Four publishers: a tool maker, a tool maker that also publishes news, and
// two outlets the news linker made. Stories of each, some of them drafts.
export function resetOutletFixtures(): void {
	calls = [];
	failures.unlink = undefined;
	viewer = null;
	db.brands = [
		{
			_id: "brand-acme",
			description: "Makes tools",
			name: "Acme",
			slug: "acme",
			verified: true,
			website: "https://acme.example.test",
		},
		{
			_id: "brand-vercel",
			logo: "https://cdn.example.test/vercel.png",
			name: "Vercel",
			orgId: "org-vercel",
			outletKey: "vercel.com",
			slug: "vercel",
			verified: true,
		},
		{
			_id: "brand-verge",
			createdFrom: "news",
			name: "The Verge",
			outletKey: "theverge.com",
			slug: "the-verge",
			verified: false,
		},
		{
			_id: "brand-tc",
			createdFrom: "news",
			logo: "https://cdn.example.test/tc.png",
			name: "TechCrunch",
			outletKey: "techcrunch.com",
			slug: "techcrunch",
			verified: false,
		},
		{
			_id: "brand-ars",
			createdFrom: "news",
			name: "Ars Technica",
			outletKey: "arstechnica.com",
			slug: "ars-technica",
			verified: false,
		},
		{
			_id: "brand-drafts",
			createdFrom: "news",
			name: "Drafts Daily",
			outletKey: "drafts.example.test",
			slug: "drafts-daily",
			verified: false,
		},
	];
	db.stories = [
		story("tc-1", "brand-tc", 3),
		story("tc-2", "brand-tc", 1),
		story("tc-3", "brand-tc", 2),
		story("tc-draft", "brand-tc", 0, "draft"),
		story("verge-1", "brand-verge", 4),
		story("ars-1", "brand-ars", 5),
		story("vercel-1", "brand-vercel", 6),
		story("vercel-2", "brand-vercel", 7),
		story("draft-1", "brand-drafts", 1, "draft"),
		story("loose-1", undefined, 1),
	];
	db.entries = [
		{
			_id: "entry-1",
			brandId: "brand-vercel",
			kind: "tool",
			name: "Deploy",
			publishedAt: new Date(Date.UTC(2026, 10, 1)),
			status: "published",
		},
		{ _id: "entry-2", brandId: "brand-vercel", status: "draft" },
		{
			_id: "entry-3",
			brandId: "brand-vercel",
			kind: "tool",
			name: "Edge",
			publishedAt: new Date(Date.UTC(2026, 10, 20)),
			status: "published",
		},
		{
			_id: "entry-4",
			brandId: "brand-acme",
			kind: "tool",
			status: "published",
		},
	];
	for (const model of [Brand, News, Entry]) {
		for (const stub of Object.values(model)) {
			stub.mockClear();
		}
	}
}
