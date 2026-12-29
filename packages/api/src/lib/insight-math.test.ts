import { describe, expect, it } from "bun:test";
import {
	chartSpan,
	compareToTypical,
	median,
	metricOf,
	totalsOverTime,
} from "./insight-math.ts";

const HOUR = 3_600_000;

describe("the usual value", () => {
	it("is the middle, not the average", () => {
		expect(median([])).toBeNull();
		expect(median([5])).toBe(5);
		expect(median([100, 1, 2])).toBe(2);
		expect(median([4, 1, 3, 2])).toBe(2.5);
	});

	it("needs three earlier values", () => {
		expect(metricOf(9, [1, 2])).toEqual({
			compare: null,
			typical: null,
			value: 9,
		});
		expect(metricOf(9, [1, 2, 3])).toEqual({
			compare: "higher",
			typical: 2,
			value: 9,
		});
	});

	it("is higher or lower only over a fifth and by two or more", () => {
		expect(compareToTypical(13, 10)).toBe("higher");
		expect(compareToTypical(12, 10)).toBe("typical");
		expect(compareToTypical(8, 10)).toBe("typical");
		expect(compareToTypical(7, 10)).toBe("lower");
		expect(compareToTypical(1, 0)).toBe("typical");
		expect(compareToTypical(2, 0)).toBe("higher");
		expect(compareToTypical(5, null)).toBeNull();
	});
});

describe("totals over time", () => {
	it("goes hour by hour for two days, then in wider steps", () => {
		expect(chartSpan(0)).toEqual({ bucketHours: 1, buckets: 1, hours: 1 });
		expect(chartSpan(48 * HOUR).bucketHours).toBe(1);
		const long = chartSpan(90 * 24 * HOUR);
		expect(long.bucketHours).toBe(45);
		expect(long.buckets).toBe(48);
	});

	it("adds up, next to the middle of the earlier ones", () => {
		expect(
			totalsOverTime({
				ageMs: 2.5 * HOUR,
				earlier: [
					new Map([[0, 1]]),
					new Map([
						[0, 2],
						[2, 4],
					]),
					new Map([[1, 9]]),
				],
				own: new Map([
					[0, 3],
					[2, 2],
				]),
			})
		).toEqual([
			{ hour: 0, post: 0, typical: 0 },
			{ hour: 1, post: 3, typical: 1 },
			{ hour: 2, post: 3, typical: 2 },
			{ hour: 3, post: 5, typical: 6 },
		]);
	});

	it("leaves the time before counting began open, not zero", () => {
		const points = totalsOverTime({
			ageMs: 3 * HOUR,
			countedFromMs: 1.5 * HOUR,
			earlier: [],
			own: new Map([[2, 4]]),
		});
		expect(points.map((point) => point.post)).toEqual([null, null, 0, 4]);
		expect(points.every((point) => point.typical === null)).toBe(true);
	});
});
