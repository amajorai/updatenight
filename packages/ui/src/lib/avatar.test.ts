import { describe, expect, test } from "bun:test";
import { getDiceBearUrl } from "./avatar";

describe("getDiceBearUrl", () => {
	test("uses the DiceBear 9.x identicon style", () => {
		const url = getDiceBearUrl("someone@example.com");
		expect(url).toContain("/9.x/identicon/svg?");
		expect(url).toContain("seed=someone%40example.com");
	});
});
