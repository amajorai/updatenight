import { describe, expect, it } from "bun:test";
import {
	addressPattern,
	countMap,
	csvCell,
	csvLine,
	escapeRegex,
	GROWTH_DAYS,
	growthSeries,
	isoOrNull,
	localDayKey,
	MAX_PAGE,
	MAX_PAGE_SIZE,
	pageWindow,
	rate,
	recentDayKeys,
	sourceCounts,
	startOfLocalDay,
} from "./stats-math.ts";

const SG = "Asia/Singapore";
const NEW_YORK = "America/New_York";

describe("local days", () => {
	it("names the day of the newsletter's clock, not of UTC", () => {
		// 17:30 UTC on 4 Dec is 01:30 on 5 Dec in Singapore.
		const at = new Date("2026-12-04T17:30:00.000Z");
		expect(localDayKey(at, SG)).toBe("2026-12-05");
		expect(localDayKey(at, "UTC")).toBe("2026-12-04");
	});

	it("lists the last days oldest first, today last", () => {
		const keys = recentDayKeys(new Date("2026-03-02T03:00:00.000Z"), SG, 4);
		expect(keys).toEqual([
			"2026-02-27",
			"2026-02-28",
			"2026-03-01",
			"2026-03-02",
		]);
	});

	it("never skips or repeats a day across a clock change", () => {
		const keys = recentDayKeys(
			new Date("2026-11-10T12:00:00.000Z"),
			NEW_YORK,
			GROWTH_DAYS
		);
		expect(keys).toHaveLength(GROWTH_DAYS);
		expect(new Set(keys).size).toBe(GROWTH_DAYS);
		expect(keys.at(-1)).toBe("2026-11-10");
		expect(keys).toContain("2026-11-01");
	});

	it("starts a local day at local midnight", () => {
		expect(startOfLocalDay("2026-12-05", SG).toISOString()).toBe(
			"2026-12-04T16:00:00.000Z"
		);
		// New York is UTC-4 before 1 Nov 2026 and UTC-5 after.
		expect(startOfLocalDay("2026-10-31", NEW_YORK).toISOString()).toBe(
			"2026-10-31T04:00:00.000Z"
		);
		expect(startOfLocalDay("2026-11-02", NEW_YORK).toISOString()).toBe(
			"2026-11-02T05:00:00.000Z"
		);
	});

	it("refuses a day that is not a day key", () => {
		expect(() => startOfLocalDay("5 Dec", SG)).toThrow("Not a day key");
	});
});

describe("growthSeries", () => {
	it("runs the reader count on from the readers before the first day", () => {
		const days = ["2026-12-01", "2026-12-02", "2026-12-03"];
		const series = growthSeries(
			days,
			100,
			new Map([
				["2026-12-01", 5],
				["2026-12-03", 2],
			]),
			new Map([
				["2026-12-02", 3],
				["2026-12-03", 1],
			])
		);
		expect(series).toEqual([
			{ day: "2026-12-01", joined: 5, left: 0, active: 105 },
			{ day: "2026-12-02", joined: 0, left: 3, active: 102 },
			{ day: "2026-12-03", joined: 2, left: 1, active: 103 },
		]);
	});

	it("ignores rows for days outside the chart", () => {
		const series = growthSeries(
			["2026-12-01"],
			0,
			new Map([["2026-11-01", 50]]),
			new Map()
		);
		expect(series).toEqual([
			{ day: "2026-12-01", joined: 0, left: 0, active: 0 },
		]);
	});
});

describe("counts", () => {
	it("turns group rows into a map and skips a missing key", () => {
		const counts = countMap([
			{ _id: "active", count: 3 },
			{ _id: null, count: 9 },
			{ _id: "pending", count: 1 },
		]);
		expect([...counts]).toEqual([
			["active", 3],
			["pending", 1],
		]);
	});

	it("lists every source, zero for one nobody came from", () => {
		expect(
			sourceCounts([
				{ _id: "site", count: 4 },
				{ _id: "substack", count: 10 },
			])
		).toEqual({ site: 4, account: 0, waitlist: 0, substack: 10, admin: 0 });
	});
});

describe("rate", () => {
	it("divides, keeps the result between 0 and 1, and is null for nothing", () => {
		expect(rate(25, 100)).toBe(0.25);
		expect(rate(0, 0)).toBeNull();
		expect(rate(3, -1)).toBeNull();
		expect(rate(120, 100)).toBe(1);
	});
});

describe("pageWindow", () => {
	it("defaults, clamps and skips", () => {
		expect(pageWindow(undefined, undefined)).toEqual({
			page: 1,
			pageSize: 50,
			skip: 0,
		});
		expect(pageWindow(3, 20)).toEqual({ page: 3, pageSize: 20, skip: 40 });
		expect(pageWindow(0, 10_000).pageSize).toBe(MAX_PAGE_SIZE);
		expect(pageWindow(-4, 0).page).toBe(1);
		expect(pageWindow(10_000_000, 10).page).toBe(MAX_PAGE);
		expect(pageWindow(Number.NaN, Number.NaN)).toEqual({
			page: 1,
			pageSize: 50,
			skip: 0,
		});
	});
});

describe("address search", () => {
	it("escapes every pattern character", () => {
		const text = "a.b*c+(d)[e]{f}|g^h$i?j\\k/l-m";
		expect(new RegExp(`^${escapeRegex(text)}$`).test(text)).toBe(true);
	});

	it("is null for an empty search", () => {
		expect(addressPattern(undefined)).toBeNull();
		expect(addressPattern("   ")).toBeNull();
	});

	it("matches the start of an address when the text has an @", () => {
		const pattern = addressPattern(" Ann@Example.com ") as RegExp;
		expect(pattern.source.startsWith("^")).toBe(true);
		expect(pattern.test("ann@example.com")).toBe(true);
		expect(pattern.test("joann@example.com")).toBe(false);
	});

	it("finds a fragment anywhere and never runs it as a pattern", () => {
		const domain = addressPattern("example.com") as RegExp;
		expect(domain.test("ann@example.com")).toBe(true);
		expect(domain.test("ann@exampleXcom")).toBe(false);
		const greedy = addressPattern(".*") as RegExp;
		expect(greedy.test("ann@example.com")).toBe(false);
		expect(greedy.test("odd.*name@example.com")).toBe(true);
	});

	it("cuts a very long search", () => {
		const pattern = addressPattern("a".repeat(1000)) as RegExp;
		expect(pattern.source.length).toBe(254);
	});
});

describe("CSV cells", () => {
	it("leaves plain text alone and writes empty for null", () => {
		expect(csvCell("ann@example.com")).toBe("ann@example.com");
		expect(csvCell(true)).toBe("true");
		expect(csvCell(null)).toBe("");
	});

	it("puts a ' before what a spreadsheet would run", () => {
		expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
		expect(csvCell("+1")).toBe("'+1");
		expect(csvCell("-1")).toBe("'-1");
		expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
		expect(csvCell("\tx")).toBe("'\tx");
	});

	it("quotes commas, quotes and line breaks", () => {
		expect(csvCell('a,"b"')).toBe('"a,""b"""');
		expect(csvCell("a\nb")).toBe('"a\nb"');
		expect(csvCell("=1,2")).toBe('"\'=1,2"');
	});

	it("ends a line with CRLF", () => {
		expect(csvLine(["a", 1, false, null])).toBe("a,1,false,\r\n");
	});

	it("writes a valid date as ISO and anything else as null", () => {
		expect(isoOrNull(new Date("2026-12-05T00:00:00.000Z"))).toBe(
			"2026-12-05T00:00:00.000Z"
		);
		expect(isoOrNull(new Date("nope"))).toBeNull();
		expect(isoOrNull(undefined)).toBeNull();
	});
});
