import { describe, expect, test } from "bun:test";
import { GRID_TILES, gridSlots } from "./onboarding-grid";
import { candidateKey, type OnboardingCandidate } from "./self-library";

const pool = (count: number): OnboardingCandidate[] =>
	Array.from({ length: count }, (_, index) => ({
		categories: [],
		href: `/tools/tool-${index}`,
		id: String(index),
		kind: "tool",
		logo: `https://example.com/${index}.png`,
		name: `Tool ${index}`,
		slug: `tool-${index}`,
	}));
const keys = (items: OnboardingCandidate[]) => new Set(items.map(candidateKey));
const names = (items: OnboardingCandidate[]) => items.map((item) => item.name);
const none = new Set<string>();

describe("the tiles of an onboarding step", () => {
	test("a removed tile and one without a logo give their place to the next", () => {
		const items = pool(GRID_TILES + 3);
		const slots = gridSlots(
			items,
			keys(items.slice(0, 1)),
			keys(items.slice(2, 3))
		);
		expect(names(slots).slice(0, 4)).toEqual([
			"Tool 12",
			"Tool 1",
			"Tool 13",
			"Tool 3",
		]);
		expect(slots).toHaveLength(GRID_TILES);
	});

	test("every tile stays when no logo loads at all", () => {
		const items = pool(GRID_TILES + 3);
		expect(names(gridSlots(items, none, keys(items)))).toEqual(
			names(items.slice(0, GRID_TILES))
		);
	});

	test("a tile the person removed never comes back for want of others", () => {
		const items = pool(3);
		const removed = keys(items.slice(1, 2));
		expect(names(gridSlots(items, removed, keys(items)))).toEqual([
			"Tool 0",
			"Tool 2",
		]);
	});
});
