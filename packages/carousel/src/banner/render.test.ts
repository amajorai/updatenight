import { describe, expect, it } from "bun:test";
import { renderBanner } from "./render";
import type { BannerInput } from "./types";

/** One pixel. */
const LOGO =
	"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const WEEK: BannerInput = {
	date: "5 December 2026",
	headline: "Amazon opens the model it used in its own shops",
	label: "Weekly digest",
	pictures: [],
	seed: "weekly-2026-12-05",
	take: 0,
	tiles: [],
	turn: 2970,
};

/** Width and height from the header of a PNG. */
function sizeOf(png: Buffer) {
	return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("renderBanner", () => {
	it("draws a whole picture also when no logo and no photo is there", async () => {
		const png = await renderBanner(WEEK);
		expect(png.toString("latin1", 1, 4)).toBe("PNG");
		expect(sizeOf(png)).toEqual([1200, 630]);
	});

	it("draws the same issue the same way, and the next one in another", async () => {
		const one = await renderBanner(WEEK);
		expect((await renderBanner(WEEK)).equals(one)).toBe(true);
		const next = await renderBanner({
			...WEEK,
			date: "12 December 2026",
			seed: "weekly-2026-12-12",
			turn: 2971,
		});
		expect(next.equals(one)).toBe(false);
	});

	it("draws another picture when the same issue is made again", async () => {
		const tiles = ["a", "b", "c", "d"].map((name) => ({ logo: LOGO, name }));
		const one = await renderBanner({ ...WEEK, tiles });
		const again = await renderBanner({ ...WEEK, take: 1, tiles });
		expect(again.equals(one)).toBe(false);
	});
});
