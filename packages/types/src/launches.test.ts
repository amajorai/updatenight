import { describe, expect, it } from "bun:test";
import { addLaunchDays, isLaunchDay, launchDayOf } from "./launches";

describe("launch days", () => {
	it("are UTC days", () => {
		expect(launchDayOf(new Date("2026-12-31T23:59:59.000Z"))).toBe(
			"2026-12-31"
		);
		expect(launchDayOf(new Date("2027-01-01T02:00:00+08:00"))).toBe(
			"2026-12-31"
		);
	});

	it("add up over the end of a month and a year", () => {
		expect(addLaunchDays("2026-12-31", 1)).toBe("2027-01-01");
		expect(addLaunchDays("2028-02-28", 1)).toBe("2028-02-29");
		expect(addLaunchDays("2027-01-01", -1)).toBe("2026-12-31");
	});

	it("only accept a real day", () => {
		expect(isLaunchDay("2026-12-31")).toBe(true);
		for (const value of ["2026-02-30", "2026-13-01", "31-12-2026", "", "x"]) {
			expect(isLaunchDay(value)).toBe(false);
		}
	});
});
