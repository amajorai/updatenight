import { describe, expect, it } from "bun:test";
import type { DomainRatingOverview } from "@updatenight/types/domain-rating";
import { renderToStaticMarkup } from "react-dom/server";
import { DomainRatingView } from "./domain-rating-view";
import { dayTicks, dayTime, scoreAxis } from "./rating-format";

const TAGS = /<[^>]+>/g;
const SPACES = /\s+/g;

const EMPTY: DomainRatingOverview = {
	configured: true,
	current: null,
	domain: "example.com",
	high: null,
	history: [],
	lastCheck: null,
	mailOn: false,
	scale: 10,
	source: { name: "Test source", url: "https://source.example" },
};
const SCORED: DomainRatingOverview = {
	...EMPTY,
	current: { asOf: "2026-12-01", day: "2026-12-12", score: 3.42 },
	high: { day: "2026-12-11", score: 3.5 },
	history: [
		{ day: "2026-12-11", score: 3.5 },
		{ day: "2026-12-12", score: 3.42 },
	],
	lastCheck: { day: "2026-12-12", outcome: "stored" },
};

const textOf = (data: DomainRatingOverview) =>
	renderToStaticMarkup(<DomainRatingView data={data} />)
		.replace(TAGS, " ")
		.replace(SPACES, " ");

describe("the domain rating page", () => {
	it("says it is not set up without the key", () => {
		const text = textOf({ ...EMPTY, configured: false });
		expect(text).toContain("Not set up.");
		expect(text).toContain("OPEN_PAGE_RANK_API_KEY");
		expect(text).toContain("Test source");
		expect(text).not.toContain("Current score");
	});

	it("shows no figure before the first score", () => {
		const text = textOf(EMPTY);
		expect(text).toContain("No scores yet.");
		expect(text).not.toContain("Current score");
	});

	it("shows the score, the all-time high and the source", () => {
		const text = textOf(SCORED);
		expect(text).toContain("Current score Measured 1 Dec 2026 3.42");
		expect(text).toContain("All-time high First reached 11 Dec 2026 3.5");
		expect(text).toContain("3.5 on 11 Dec 2026, 3.42 on 12 Dec 2026.");
		expect(text).toContain("Test source");
		expect(text).not.toContain("No score was stored");
	});

	it("says why the last check gave no score, and keeps the scores", () => {
		const text = textOf({
			...SCORED,
			lastCheck: { day: "2026-12-13", outcome: "key_refused" },
		});
		expect(text).toContain("No score was stored on 13 Dec 2026.");
		expect(text).toContain("refused the key");
		expect(text).toContain("3.42");
	});
});

describe("the chart's scale", () => {
	it("runs between whole numbers around the scores, inside the source's", () => {
		const at = (...scores: number[]) =>
			scoreAxis(
				scores.map((score) => ({ day: "2026-12-12", score })),
				10
			);
		expect(at()).toEqual([0, 10]);
		expect(at(3.2, 4.1)).toEqual([3, 5]);
		expect(at(3, 3)).toEqual([2, 4]);
		expect(at(0)).toEqual([0, 1]);
		expect(at(10)).toEqual([9, 10]);
	});

	it("marks a few days, the first and the last among them", () => {
		const history = Array.from({ length: 20 }, (_, index) => ({
			day: `2026-12-${String(index + 1).padStart(2, "0")}`,
			score: 3,
		}));
		const ticks = dayTicks(history);
		expect(ticks).toHaveLength(6);
		expect(ticks[0]).toBe(dayTime("2026-12-01"));
		expect(ticks.at(-1)).toBe(dayTime("2026-12-20"));
		expect(dayTicks(history.slice(0, 3))).toHaveLength(3);
	});
});
