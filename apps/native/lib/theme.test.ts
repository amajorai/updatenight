import { describe, expect, it } from "bun:test";
import { getNextTheme } from "./theme";

describe("native appearance setting", () => {
	it("toggles from light to dark", () => {
		expect(getNextTheme("light")).toBe("dark");
	});

	it("toggles dark and unknown stored values back to light", () => {
		expect(getNextTheme("dark")).toBe("light");
		expect(getNextTheme("system")).toBe("light");
	});
});
