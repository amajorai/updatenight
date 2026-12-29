import { describe, expect, test } from "bun:test";
import { copiedShare, hasCopiedRun, textWords } from "./copy-check.ts";

const SOURCE =
	"The quick tool was built by six people over one long year and it now runs in every office of the company.";

describe("hasCopiedRun", () => {
	test("finds twelve words in a row, whatever the case and the signs", () => {
		expect(
			hasCopiedRun(
				"They say: THE QUICK TOOL, was built by six people (over one long) year!",
				SOURCE
			)
		).toBe(true);
	});

	test("leaves a shorter run alone", () => {
		expect(
			hasCopiedRun("It was built by six people over one long winter.", SOURCE)
		).toBe(false);
	});

	test("reads Chinese sign by sign", () => {
		expect(textWords("新工具 v3")).toEqual(["新", "工", "具", "v3"]);
		const passage = "这家公司今天发布了新的开发工具";
		expect(hasCopiedRun(`据报道${passage}。`, `${passage}，价格不变。`)).toBe(
			true
		);
	});
});

describe("copiedShare", () => {
	test("is 1 for the same text, 0 for another one and for no text", () => {
		expect(copiedShare(SOURCE, `Intro. ${SOURCE}`)).toBe(1);
		expect(
			copiedShare("A fully different report about seven other things.", SOURCE)
		).toBe(0);
		expect(copiedShare("", SOURCE)).toBe(0);
	});
});
