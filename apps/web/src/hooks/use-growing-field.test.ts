import { describe, expect, test } from "bun:test";
import { fitField } from "./use-growing-field";

/** A field that notes every height it is given. */
function field(scrollHeight: number) {
	const heights: string[] = [];
	const style = {
		get height() {
			return heights.at(-1) ?? "";
		},
		set height(value: string) {
			heights.push(value);
		},
	};
	return { heights, scrollHeight, style };
}

describe("fitField", () => {
	test("takes the height of the text, measured from scratch", () => {
		const box = field(58);
		fitField(box, 144);
		expect(box.heights).toEqual(["auto", "58px"]);
	});

	test("stops at the tallest it may be", () => {
		const box = field(900);
		fitField(box, 144);
		expect(box.style.height).toBe("144px");
	});
});
