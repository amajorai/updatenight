import { describe, expect, it } from "bun:test";
import { parseThemePreference, THEME_PREFERENCES } from "./theme";

describe("native appearance setting", () => {
	it("keeps a stored light or dark choice", () => {
		expect(parseThemePreference("light")).toBe("light");
		expect(parseThemePreference("dark")).toBe("dark");
	});

	it("follows the phone for a missing or unknown value", () => {
		expect(parseThemePreference(null)).toBe("system");
		expect(parseThemePreference(undefined)).toBe("system");
		expect(parseThemePreference("blue")).toBe("system");
		expect(parseThemePreference("system")).toBe("system");
	});

	it("offers System first, then Light and Dark", () => {
		expect(THEME_PREFERENCES).toEqual(["system", "light", "dark"]);
	});
});
