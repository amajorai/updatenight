import { describe, expect, it } from "bun:test";
import { ageLabel, roundTop } from "./compare-chart";

describe("the axes of the compare chart", () => {
	it("writes an age in hours, then days", () => {
		expect(ageLabel(3)).toBe("3h");
		expect(ageLabel(24)).toBe("1d");
		expect(ageLabel(52)).toBe("2d 4h");
	});

	it("ends at a round number at or above the highest value", () => {
		expect([0, 1, 2, 3, 6, 10, 11, 21, 51, 100].map(roundTop)).toEqual([
			1, 1, 2, 5, 10, 10, 20, 50, 100, 100,
		]);
	});
});
