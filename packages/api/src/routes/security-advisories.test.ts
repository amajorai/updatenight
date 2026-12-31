import { beforeEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

mock.module("@updatenight/auth", () => ({ auth: {} }));

const row = {
	_id: "65a000000000000000000001",
	cveId: "CVE-2026-1000",
	entries: [{ kind: "tool", name: "Acme Editor", slug: "acme-editor" }],
	exploited: true,
	ghsaId: "GHSA-aaaa-bbbb-cccc",
	matchUrls: ["https://github.com/acme/editor"],
	matchedAt: new Date("2026-12-30T00:00:00Z"),
	packages: [
		{ affected: "< 2", ecosystem: "npm", fixed: "2.0.0", name: "acme" },
	],
	publishedAt: new Date("2026-12-29T00:00:00Z"),
	references: ["https://acme.test/advisory"],
	score: 9.8,
	severity: "critical" as const,
	sourceRepo: "https://github.com/acme/editor",
	summary: "A file name can run code.",
	title: "Acme editor runs code",
	updatedAt: new Date("2026-12-30T00:00:00Z"),
	withdrawnAt: null,
};

let filters: Record<string, unknown>[] = [];
let skips: number[] = [];
const SecurityAdvisory = {
	countDocuments: () => Promise.resolve(41),
	find: (filter: Record<string, unknown>) => {
		filters.push(filter);
		const chain = {
			lean: () => Promise.resolve([row]),
			limit: () => chain,
			skip: (count: number) => {
				skips.push(count);
				return chain;
			},
			sort: () => chain,
		};
		return chain;
	},
};
mock.module("../lib/connected-db.ts", () => ({
	connectedDb: () => Promise.resolve({ SecurityAdvisory }),
}));

class SearchLimitError extends Error {
	reason = "rate_limit" as const;
	retryAfterSeconds = 30;
}
let searches = 0;
let limited = false;
mock.module("../lib/public-writes.ts", () => ({
	admitKeywordSearch: () => {
		searches += 1;
		return limited
			? Promise.reject(new SearchLimitError("limit"))
			: Promise.resolve();
	},
	publicWriteIdentity: () => "caller",
	SearchLimitError,
}));

const { securityAdvisories } = await import("./security-advisories.ts");
const app = new Hono<AppEnv>().route(
	"/security-advisories",
	securityAdvisories
);
const get = (query = "") => app.request(`/security-advisories${query}`);

beforeEach(() => {
	filters = [];
	skips = [];
	searches = 0;
	limited = false;
});

describe("GET /security-advisories", () => {
	it("answers a page of advisories with their public fields only", async () => {
		const response = await get("?page=2");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("public, max-age=300");
		expect(await response.json()).toEqual({
			items: [
				{
					cveId: "CVE-2026-1000",
					entries: [{ kind: "tool", name: "Acme Editor", slug: "acme-editor" }],
					exploited: true,
					id: "GHSA-aaaa-bbbb-cccc",
					packages: row.packages,
					publishedAt: "2026-12-29T00:00:00.000Z",
					references: ["https://acme.test/advisory"],
					score: 9.8,
					severity: "critical",
					sourceRepo: "https://github.com/acme/editor",
					summary: "A file name can run code.",
					title: "Acme editor runs code",
					updatedAt: "2026-12-30T00:00:00.000Z",
					url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc",
				},
			],
			limit: 20,
			page: 2,
			total: 41,
		});
		expect(skips).toEqual([20]);
	});

	it("never lists withdrawn advisories", async () => {
		await get();
		expect(filters).toEqual([{ withdrawnAt: null }]);
		expect(searches).toBe(0);
	});

	it("filters by severity, ecosystem and entries of the directory", async () => {
		await get("?severity=high&ecosystem=npm&affected=1");
		expect(filters).toEqual([
			{
				"entries.0": { $exists: true },
				ecosystems: "npm",
				severity: "high",
				withdrawnAt: null,
			},
		]);
	});

	it("filters by one entry of the directory", async () => {
		await get("?entry=component-library:acme-ui");
		expect(filters).toEqual([
			{
				entries: { $elemMatch: { kind: "component-library", slug: "acme-ui" } },
				withdrawnAt: null,
			},
		]);
	});

	it("leaves out an entry it cannot read", async () => {
		const unreadable = ["acme", "tool:", "news:acme", "tool:a%20b"];
		for (const entry of unreadable) {
			await get(`?entry=${entry}`);
		}
		expect(filters).toEqual(unreadable.map(() => ({ withdrawnAt: null })));
	});

	it("leaves out filters it does not know", async () => {
		const response = await get(
			"?severity=awful&ecosystem=x&affected=no&page=x"
		);
		expect(response.status).toBe(200);
		expect(filters).toEqual([{ withdrawnAt: null }]);
		expect(skips).toEqual([0]);
	});

	it("goes on after page 50 and never starts again at the first page", async () => {
		const later = await get("?page=51");
		expect(await later.json()).toMatchObject({ page: 51 });
		const far = await get("?page=20000");
		expect(await far.json()).toMatchObject({ page: 10_000 });
		expect(skips).toEqual([1000, 199_980]);
	});

	it("searches the words as they are typed", async () => {
		await get(`?q=${encodeURIComponent("a.c")}`);
		expect(searches).toBe(1);
		const clauses = filters[0]?.$or as Record<string, RegExp>[];
		expect(clauses.flatMap(Object.keys)).toEqual([
			"title",
			"summary",
			"cveId",
			"ghsaId",
			"packages.name",
		]);
		expect(clauses[0]?.title?.test("a.C")).toBe(true);
		expect(clauses[0]?.title?.test("abc")).toBe(false);
	});

	it("says when there were too many searches", async () => {
		limited = true;
		const response = await get("?q=acme");
		expect(response.status).toBe(429);
		expect(response.headers.get("retry-after")).toBe("30");
		expect(await response.json()).toMatchObject({ reason: "rate_limit" });
		expect(filters).toEqual([]);
	});
});
