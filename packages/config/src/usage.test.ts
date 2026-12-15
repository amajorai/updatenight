import { describe, expect, it } from "bun:test";
import { USAGE_SYNC_ENV, usageSyncEnabled } from "./usage.ts";

describe("the usage sync switch", () => {
	it("is named once", () => {
		expect(USAGE_SYNC_ENV).toBe("USAGE_SYNC_ENABLED");
	});

	it("is on unless the value is false", () => {
		for (const value of [undefined, "", "true", "1", "yes", "on"]) {
			expect(usageSyncEnabled({ USAGE_SYNC_ENABLED: value })).toBe(true);
		}
		expect(usageSyncEnabled({})).toBe(true);
	});

	it("is off for false in any case", () => {
		for (const value of ["false", "FALSE", " False "]) {
			expect(usageSyncEnabled({ USAGE_SYNC_ENABLED: value })).toBe(false);
		}
	});
});
