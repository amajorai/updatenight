import { describe, expect, test } from "bun:test";
import {
	type DemoBox,
	demoColours,
	MAX_DEMO_HEIGHT,
	MIN_DRAWN,
	pickDemo,
} from "./demo-shot.ts";

function box(id: string, fields: Partial<DemoBox> = {}): DemoBox {
	return {
		code: false,
		height: 350,
		id,
		outside: false,
		rule: 1,
		text: "Button",
		top: 400,
		visible: true,
		width: 700,
		...fields,
	};
}

describe("pickDemo", () => {
	test("takes the surest sign first, then the highest on the page", () => {
		const boxes = [
			box("later", { rule: 0, top: 900 }),
			box("first", { rule: 0, top: 500 }),
			box("guess", { rule: 5, top: 100 }),
		];

		expect(pickDemo(boxes)?.id).toBe("first");
	});

	test.each<[string, Partial<DemoBox>]>([
		["a code block", { code: true }],
		["a hidden part", { visible: false }],
		["the site's menu", { outside: true }],
		["a small part", { width: 120 }],
		["the whole page", { height: MAX_DEMO_HEIGHT + 1 }],
		["a demo that still loads", { text: "Loading..." }],
		["a tab with an install command", { tab: "pnpm" }],
	])("never takes %s", (_name, fields) => {
		expect(pickDemo([box("a", fields)])).toBeUndefined();
	});

	test("takes the preview tab", () => {
		expect(pickDemo([box("a", { tab: "Preview" })])?.id).toBe("a");
	});
});

/** A canvas of one colour with a border line and a block in the middle. */
function pixels(width: number, height: number, block: number): number[] {
	const rgba: number[] = [];
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
			const inBlock =
				Math.abs(x - width / 2) < block && Math.abs(y - height / 2) < block;
			let colour = [250, 250, 249];
			if (edge) {
				colour = [120, 120, 120];
			} else if (inBlock) {
				colour = [20, 20, 200];
			}
			rgba.push(...colour, 255);
		}
	}
	return rgba;
}

describe("demoColours", () => {
	test("reads the colour around the demo, not its border line", () => {
		const { background, drawn } = demoColours(pixels(100, 60, 6), 100, 60);

		expect(background).toBe("#fafaf9");
		expect(drawn).toBeGreaterThan(MIN_DRAWN);
	});

	test("an empty canvas has nothing drawn on it", () => {
		expect(demoColours(pixels(100, 60, 0), 100, 60).drawn).toBe(0);
	});
});
