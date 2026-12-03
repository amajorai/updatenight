import { describe, expect, it } from "bun:test";
import { currentSeason, seasonById } from "./seasons";

const on = (month: number, day: number) => new Date(2026, month - 1, day, 12);

describe("currentSeason", () => {
	it("snows through December until New Year's Eve", () => {
		expect(currentSeason(on(12, 1))?.id).toBe("christmas");
		expect(currentSeason(on(12, 30))?.id).toBe("christmas");
		expect(currentSeason(on(12, 31))?.id).toBe("new_year");
		expect(currentSeason(on(1, 2))?.id).toBe("new_year");
	});

	it("gives 14 February to Valentine's Day inside Chinese New Year", () => {
		expect(currentSeason(on(2, 13))?.id).toBe("cny");
		expect(currentSeason(on(2, 14))?.id).toBe("valentine");
		expect(currentSeason(on(2, 15))?.id).toBe("cny");
	});

	it("has quiet days with no season", () => {
		expect(currentSeason(on(1, 10))).toBeNull();
		expect(currentSeason(on(7, 4))).toBeNull();
	});

	it("covers the other dates", () => {
		expect(currentSeason(on(3, 17))?.id).toBe("st_patrick");
		expect(currentSeason(on(4, 1))?.id).toBe("easter");
		expect(currentSeason(on(10, 31))?.id).toBe("halloween");
	});
});

describe("seasonById", () => {
	it("finds a season by id and ignores unknown ids", () => {
		expect(seasonById("halloween")?.label).toBe("Halloween");
		expect(seasonById("summer")).toBeNull();
		expect(seasonById(null)).toBeNull();
	});
});
