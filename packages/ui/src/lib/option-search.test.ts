import { describe, expect, test } from "bun:test";
import {
	findOptions,
	moveOption,
	optionByLetters,
} from "@updatenight/ui/lib/option-search";

const ZONES = [
	{ label: "UTC", value: "UTC" },
	{ keywords: "GMT-3", label: "America/São Paulo", value: "a" },
	{ keywords: "GMT-5", label: "America/New York", value: "b" },
	{ disabled: true, label: "Asia/Seoul", value: "c" },
	{ keywords: "GMT+8", label: "Asia/Singapore", value: "d" },
];

const found = (query: string) =>
	findOptions(ZONES, query).map(({ value }) => value);

describe("findOptions", () => {
	test("finds every typed word, in any order and without accents", () => {
		expect(found("")).toHaveLength(5);
		expect(found("sao")).toEqual(["a"]);
		expect(found("york amer")).toEqual(["b"]);
		expect(found("asia/sing")).toEqual(["d"]);
		expect(found("nowhere")).toEqual([]);
	});

	test("finds a choice by its extra words, sign included", () => {
		expect(found("gmt-5")).toEqual(["b"]);
		expect(found("gmt+8")).toEqual(["d"]);
	});
});

describe("moveOption", () => {
	test("skips what cannot be picked and stops at the ends", () => {
		expect(moveOption(ZONES, 2, "ArrowDown")).toBe(4);
		expect(moveOption(ZONES, 4, "ArrowDown")).toBe(4);
		expect(moveOption(ZONES, 4, "ArrowUp")).toBe(2);
		expect(moveOption(ZONES, 0, "ArrowUp")).toBe(0);
		expect(moveOption(ZONES, 2, "Home")).toBe(0);
		expect(moveOption(ZONES, 0, "End")).toBe(4);
	});

	test("starts at an end when nothing is picked", () => {
		expect(moveOption(ZONES, -1, "ArrowDown")).toBe(0);
		expect(moveOption(ZONES, -1, "ArrowUp")).toBe(4);
		expect(moveOption([], -1, "ArrowDown")).toBe(-1);
	});

	test("leaves other keys alone", () => {
		expect(moveOption(ZONES, 0, "a")).toBeNull();
	});
});

describe("optionByLetters", () => {
	test("one letter again walks through its choices", () => {
		expect(optionByLetters(ZONES, -1, "a")).toBe(1);
		expect(optionByLetters(ZONES, 1, "aa")).toBe(2);
		expect(optionByLetters(ZONES, 4, "a")).toBe(1);
	});

	test("more letters go to the choice that starts with them", () => {
		expect(optionByLetters(ZONES, 1, "am")).toBe(1);
		expect(optionByLetters(ZONES, 0, "asia/si")).toBe(4);
		expect(optionByLetters(ZONES, 0, "zz")).toBeNull();
	});
});
