import { describe, expect, it } from "bun:test";
import { USAGE_SYNC_ENV, usageSyncEnabled } from "./usage.ts";

describe("the usage sync switch", () => {
	it("is named once", () => {
		expect(USAGE_SYNC_ENV).toBe("USAGE_SYNC_ENABLED");
	});

	it("is off unless the value is true", () => {
		for (const value of [undefined, "", "false", "1", "yes", "on"]) {
			expect(usageSyncEnabled({ USAGE_SYNC_ENABLED: value })).toBe(false);
		}
		expect(usageSyncEnabled({})).toBe(false);
	});

	it("is on for true in any case", () => {
		for (const value of ["true", "TRUE", " True "]) {
			expect(usageSyncEnabled({ USAGE_SYNC_ENABLED: value })).toBe(true);
		}
	});
});
