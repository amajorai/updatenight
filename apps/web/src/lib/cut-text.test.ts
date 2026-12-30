import { expect, test } from "bun:test";
import { cutText } from "./cut-text";

test("a cut never leaves half of an emoji", () => {
	expect(cutText("ab🚀cd", 2)).toBe("ab");
	expect(cutText("ab🚀cd", 3)).toBe("ab");
	expect(cutText("ab🚀cd", 4)).toBe("ab🚀");
	expect(cutText("ab🚀", 9)).toBe("ab🚀");
	expect(cutText("ab", 0)).toBe("");
});
