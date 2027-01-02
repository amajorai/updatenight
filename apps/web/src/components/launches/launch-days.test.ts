import { describe, expect, test } from "bun:test";
import type { OwnLaunch } from "@updatenight/types/launches";
import {
	dayOptionLabel,
	isOpenLaunch,
	laneOf,
	moveDays,
	openDay,
} from "./launch-days";

const DAY = "2027-01-01";
const places = (freeLeft: number, paidLeft: number, day = DAY) => ({
	day,
	freeLeft,
	paidLeft,
});
const launch = (overrides: Partial<OwnLaunch> = {}): OwnLaunch => ({
	canCancel: true,
	canMove: true,
	day: DAY,
	id: "1",
	lane: "free",
	projectId: "2",
	projectTitle: "Notes",
	status: "scheduled",
	...overrides,
});

describe("the days to choose from", () => {
	test("offer a paid place only when free ones are gone and it is sold", () => {
		expect(laneOf(places(1, 3), true)).toBe("free");
		expect(laneOf(places(0, 3), true)).toBe("paid");
		expect(laneOf(places(0, 3), false)).toBeNull();
		expect(laneOf(places(0, 0), true)).toBeNull();
	});

	test("say what is left, and nothing of a paid place that is not sold", () => {
		expect(dayOptionLabel(places(1, 3), true)).toEndWith(", 1 free place left");
		expect(dayOptionLabel(places(0, 2), true)).toEndWith(
			", 2 paid places left"
		);
		expect(dayOptionLabel(places(0, 2), false)).toEndWith(", full");
	});

	test("go on to the next day with a place when the chosen one is full", () => {
		const days = [
			places(1, 0),
			places(0, 1, "2027-01-02"),
			places(2, 2, "2027-01-03"),
		];
		expect(openDay(days, undefined, false)?.day).toBe(DAY);
		expect(openDay(days, "2027-01-03", false)?.day).toBe("2027-01-03");
		expect(openDay(days, "2027-01-02", false)?.day).toBe("2027-01-03");
		expect(openDay(days, "2027-01-02", true)?.day).toBe("2027-01-02");
		expect(openDay(days, "2027-01-04", false)?.day).toBe(DAY);
		expect(openDay([places(0, 1)], DAY, false)).toBeUndefined();
	});

	test("move a launch to a place of its own kind on another day", () => {
		const days = [
			places(1, 0),
			places(0, 1, "2027-01-02"),
			places(2, 2, "2027-01-03"),
		];
		expect(moveDays(launch(), days).map((item) => item.day)).toEqual([
			"2027-01-03",
		]);
		expect(
			moveDays(launch({ lane: "paid", status: "unplaced" }), days).map(
				(item) => item.day
			)
		).toEqual(["2027-01-02", "2027-01-03"]);
	});

	test("a project is free again after its day", () => {
		expect(isOpenLaunch(launch(), DAY)).toBe(true);
		expect(isOpenLaunch(launch(), "2027-01-02")).toBe(false);
		expect(isOpenLaunch(launch({ status: "held" }), DAY)).toBe(true);
		expect(isOpenLaunch(launch({ status: "unplaced" }), DAY)).toBe(false);
	});
});
