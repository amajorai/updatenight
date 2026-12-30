import { describe, expect, it } from "bun:test";
import {
	daysToRoll,
	rollUp,
	type ShareRow,
	startOfDay,
	type ViewRow,
	viewsBetween,
} from "./insight-rollup.ts";

const view = (fields: Partial<ViewRow> = {}): ViewRow => ({
	day: "2026-12-29",
	kind: "post",
	targetId: "post-1",
	userId: null,
	viewer: "v1",
	views: 1,
	...fields,
});
const share = (fields: Partial<ShareRow> = {}): ShareRow => ({
	day: "2026-12-29",
	targetId: "post-1",
	userId: "bob",
	...fields,
});
const OWNERS: Record<string, string> = {
	"ada-profile": "ada",
	"post-1": "ada",
	"post-2": "grace",
};
const ownerOf = (id: string) => OWNERS[id];

describe("the counts of a day", () => {
	it("counts one viewer of a post and the profile once", () => {
		expect(
			rollUp(
				[
					view({ views: 2 }),
					view({ kind: "profile", targetId: "ada-profile" }),
					view({ viewer: "v2" }),
				],
				[share(), share({ userId: "cat" })],
				ownerOf
			)
		).toEqual([
			{
				day: "2026-12-29",
				postViews: 3,
				profileViews: 1,
				shares: 2,
				userId: "ada",
				viewers: 2,
			},
		]);
	});

	it("keeps people and days apart", () => {
		const rows = rollUp(
			[
				view(),
				view({ targetId: "post-2" }),
				view({ day: "2026-12-28", viewer: "v1" }),
			],
			[],
			ownerOf
		);
		expect(rows.map((row) => [row.userId, row.day, row.viewers])).toEqual([
			["ada", "2026-12-29", 1],
			["grace", "2026-12-29", 1],
			["ada", "2026-12-28", 1],
		]);
	});

	it("leaves out own views and shares, and pages without an owner", () => {
		expect(
			rollUp(
				[view({ userId: "ada" }), view({ targetId: "gone" })],
				[share({ userId: "ada" }), share({ targetId: "gone" })],
				ownerOf
			)
		).toEqual([]);
	});

	it("holds counts only, nothing about who viewed", () => {
		const [row] = rollUp([view({ userId: "bob" })], [], ownerOf);
		expect(JSON.stringify(row)).not.toContain("v1");
		expect(JSON.stringify(row)).not.toContain("bob");
	});
});

describe("the days that are written", () => {
	const noon = Date.parse("2026-12-30T12:00:00+08:00");

	it("starts 89 days back and never takes today", () => {
		const days = daysToRoll(null, noon);
		expect(days).toHaveLength(89);
		expect(days[0]).toBe("2026-10-02");
		expect(days.at(-1)).toBe("2026-12-29");
	});

	it("goes on after the last written day", () => {
		expect(daysToRoll("2026-12-27", noon)).toEqual([
			"2026-12-28",
			"2026-12-29",
		]);
		expect(daysToRoll("2026-12-29", noon)).toEqual([]);
	});

	it("waits ten minutes after midnight in Singapore", () => {
		const at = (time: string) => Date.parse(`2026-12-30T${time}+08:00`);
		expect(daysToRoll("2026-12-28", at("00:09:00"))).toEqual([]);
		expect(daysToRoll("2026-12-28", at("00:10:00"))).toEqual(["2026-12-29"]);
	});

	it("knows when a day starts", () => {
		expect(startOfDay("2026-12-30").toISOString()).toBe(
			"2026-12-29T16:00:00.000Z"
		);
	});
});

it("reads only the pages of the person it is asked for", () => {
	const [from, to] = [new Date(0), new Date(1)];
	expect(
		viewsBetween(from, to, { postIds: ["p"], profileId: "me" })
	).toMatchObject({
		$or: [
			{ kind: "post", targetId: { $in: ["p"] } },
			{ kind: "profile", targetId: "me" },
		],
	});
	expect(viewsBetween(from, to)).toMatchObject({
		kind: { $in: ["post", "profile"] },
	});
});
