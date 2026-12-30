import { describe, expect, it } from "bun:test";
import { cardAtEdge } from "./use-loop-carousel";

// 30 cards of 336px, with five copies in front of them.
const ROW = { count: 30, start: 5 * 336, width: 30 * 336 };

describe("the card at the left edge of an endless row", () => {
	it("counts from the first real card, not from the copies", () => {
		expect(cardAtEdge(5 * 336, ROW)).toBe(0);
		expect(cardAtEdge(31 * 336, ROW)).toBe(26);
	});

	it("says how far a card is past the edge when the row stops between two", () => {
		expect(cardAtEdge(9 * 336 + 84, ROW)).toBe(4.25);
	});

	it("is the first card again where the row wraps round", () => {
		expect(cardAtEdge(35 * 336, ROW)).toBe(0);
	});
});
