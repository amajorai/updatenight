import { describe, expect, test } from "bun:test";
import { CHART_COLORS } from "./chart-colors.ts";

/** The least contrast of a line in a chart (WCAG AA, 1.4.11). */
const LEAST = 3;
/** The grey of a panel under a chart, a little past the real one. */
const PANEL = { dark: "#1c1c1c", light: "#f2f2f2" };

function luminance(hex: string): number {
	const [red = 0, green = 0, blue = 0] = [1, 3, 5]
		.map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
		.map((part) =>
			part <= 0.040_45 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
		);
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string): number {
	const [low = 0, high = 0] = [luminance(one), luminance(other)].sort(
		(a, b) => a - b
	);
	return (high + 0.05) / (low + 0.05);
}

describe("the colours of our charts", () => {
	for (const [name, color] of Object.entries(CHART_COLORS)) {
		test(`${name} is clear on a panel, light and dark`, () => {
			expect(contrast(color.light, PANEL.light)).toBeGreaterThanOrEqual(LEAST);
			expect(contrast(color.dark, PANEL.dark)).toBeGreaterThanOrEqual(LEAST);
		});
	}

	test("the check fails the pale colours from before in light", () => {
		for (const pale of ["#0ea5e9", "#10b981", "#f59e0b", "#fbbf24"]) {
			expect(contrast(pale, PANEL.light)).toBeLessThan(LEAST);
		}
	});

	test("dark keeps its bright colours", () => {
		expect(
			Object.values(CHART_COLORS)
				.map((color) => color.dark)
				.sort()
		).toEqual([
			"#0ea5e9",
			"#10b981",
			"#8b5cf6",
			"#f43f5e",
			"#f59e0b",
			"#fbbf24",
		]);
	});
});
