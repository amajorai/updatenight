import { describe, expect, it } from "bun:test";
import { skyVersion } from "../night/sky-version";
import { bannerHeadline, bannerLook, bannerTiles } from "./look";

const PICTURE = "data:image/webp;base64,AAAA";
const tile = (name: string, logo = PICTURE) => ({ logo, name });
const TILES = ["a", "b", "c", "d", "e", "f"].map((name) => tile(name));

function look(turn: number, take = 0, pictures = [PICTURE], tiles = TILES) {
	return bannerLook({
		pictures,
		seed: `weekly-${turn}`,
		take,
		tiles,
		turn,
	});
}

const WHOLE_WORD = /(?:agents|that|read|logs)…$/;

describe("bannerLook", () => {
	it("is the same for the same issue", () => {
		expect(look(2970)).toEqual(look(2970));
	});

	it("gives the next issue another sky, order and tilts", () => {
		for (let turn = 2960; turn < 2990; turn++) {
			const one = look(turn);
			const next = look(turn + 1);
			expect(skyVersion(next.sky)).not.toBe(skyVersion(one.sky));
			expect(next.layout).not.toBe(one.layout);
			expect(next.seed).not.toBe(one.seed);
		}
	});

	it("gives another drawing of one issue another sky and order", () => {
		for (let take = 0; take < 12; take++) {
			const one = look(2970, take);
			const again = look(2970, take + 1);
			expect(skyVersion(again.sky)).not.toBe(skyVersion(one.sky));
			expect(again.layout).not.toBe(one.layout);
		}
	});

	it("has an order without a hole when there is nothing to show", () => {
		expect(look(2970, 0, [], []).layout).toBe("plain");
		for (let turn = 0; turn < 6; turn++) {
			expect(look(turn, 0, [], TILES.slice(0, 2)).layout).not.toBe("below");
		}
	});
});

describe("bannerTiles", () => {
	it("keeps real logos only, and never one alone", () => {
		expect(bannerTiles([tile("a"), tile("b", "")])).toEqual([]);
		expect(
			bannerTiles([tile("a"), tile("b", "https://x.example/1.png"), tile("c")])
		).toHaveLength(2);
		expect(bannerTiles(TILES)).toHaveLength(5);
	});
});

describe("bannerHeadline", () => {
	it("drops emoji, which the fonts cannot draw", () => {
		expect(bannerHeadline("Show 1 thing \u{1f680} now\u2122")).toBe(
			"Show 1 thing now\u2122"
		);
	});

	it("ends a very long one at a whole word", () => {
		const long = bannerHeadline("agents that read logs, ".repeat(12));
		expect(long.length).toBeLessThanOrEqual(121);
		expect(long).toMatch(WHOLE_WORD);
	});
});
