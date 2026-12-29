import { describe, expect, it } from "bun:test";
import { originFilter, withOrigin } from "./item-origin.ts";

describe("withOrigin", () => {
	it("answers the automation's finds as auto and drops source", () => {
		for (const kind of ["feed", "reference", "trending", "agent"]) {
			const row = withOrigin({ name: "x", source: { kind, ref: "r" } });
			expect(row).toEqual({ name: "x", origin: "auto" });
		}
	});

	it("answers a person's picks as curated", () => {
		for (const kind of ["discord", "telegram", "github", "manual"]) {
			expect(withOrigin({ source: { kind } })).toEqual({ origin: "curated" });
		}
		// A stored item with no source kind was made by hand.
		expect(withOrigin({ source: null })).toEqual({ origin: "curated" });
	});

	it("leaves a row whose query did not read source as it is", () => {
		const row = { name: "x" };
		expect(withOrigin(row)).toBe(row);
	});
});

describe("originFilter", () => {
	it("keeps one origin, or everything without one", () => {
		expect(originFilter("auto")).toEqual({
			"source.kind": { $in: ["feed", "reference", "trending", "agent"] },
		});
		expect(originFilter("curated")).toEqual({
			"source.kind": { $nin: ["feed", "reference", "trending", "agent"] },
		});
		expect(originFilter(undefined)).toEqual({});
	});
});
