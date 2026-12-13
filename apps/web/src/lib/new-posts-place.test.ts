import { describe, expect, test } from "bun:test";
import {
	PILL_LAYER,
	PILL_MOTION,
	PILL_PHONE_MAX,
	PILL_PHONE_QUERY,
	pillPlacement,
} from "./new-posts-place";

const DIGITS = /\d+/;

describe("pillPlacement", () => {
	test("phones pin it to the screen from the start, scrolled or not", () => {
		expect(pillPlacement({ tabsTop: 1450, viewTop: 0, width: 390 })).toBe(
			"fixed"
		);
		expect(pillPlacement({ tabsTop: -900, viewTop: 0, width: 390 })).toBe(
			"fixed"
		);
		expect(
			pillPlacement({ tabsTop: 600, viewTop: 0, width: PILL_PHONE_MAX })
		).toBe("fixed");
	});

	test("wider screens put it beside the tabs while they are in view", () => {
		expect(pillPlacement({ tabsTop: 603, viewTop: 0, width: 1440 })).toBe(
			"beside"
		);
		expect(pillPlacement({ tabsTop: 0, viewTop: 0, width: 768 })).toBe(
			"beside"
		);
		expect(pillPlacement({ tabsTop: 80, viewTop: 64, width: 1024 })).toBe(
			"beside"
		);
	});

	test("once the tabs scroll under the top, it is pinned at the top", () => {
		expect(pillPlacement({ tabsTop: -1, viewTop: 0, width: 1440 })).toBe(
			"pinned"
		);
		expect(pillPlacement({ tabsTop: 40, viewTop: 64, width: 1024 })).toBe(
			"pinned"
		);
	});

	test("the media query matches the same widths", () => {
		expect(PILL_PHONE_QUERY).toBe("(max-width: 767px)");
	});
});

describe("PILL_MOTION", () => {
	const classes = PILL_MOTION.split(" ");

	test("fades in over 200ms", () => {
		expect(classes).toContain("starting:opacity-0");
		expect(classes).toContain("duration-200");
	});

	test("drops 8px only when motion is on, and only fades when it is off", () => {
		expect(classes).toContain("motion-safe:starting:-translate-y-2");
		expect(classes).not.toContain("starting:-translate-y-2");
		expect(classes).toContain("motion-reduce:transition-opacity");
		expect(classes).not.toContain("motion-reduce:transition-none");
	});
});

describe("PILL_LAYER", () => {
	test("sits over the feed (z-30) and under scrims (z-40) and sheets (z-50)", () => {
		const z = Number(PILL_LAYER.match(DIGITS)?.[0]);
		expect(z).toBeGreaterThan(30);
		expect(z).toBeLessThan(40);
	});
});
