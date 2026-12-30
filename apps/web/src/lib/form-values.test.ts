import { describe, expect, test } from "bun:test";
import {
	COMMUNITY_MAX_TAGS,
	COMMUNITY_TAG_LENGTH,
} from "@updatenight/types/community-limits";
import { commaList, listHint, listProblem } from "./form-values";

const TAGS = { max: COMMUNITY_MAX_TAGS, noun: "tag" };

/** What someone types for `count` tags. */
function typed(count: number): string {
	return Array.from({ length: count }, (_, index) => `tag ${index + 1}`).join(
		", "
	);
}

describe("lists with commas", () => {
	test("the hint names both limits", () => {
		expect(listHint(TAGS)).toBe(
			"Up to 8 tags, with commas between them. Each can have up to 32 characters."
		);
	});

	test("the most tags are fine, one more is told with the count", () => {
		expect(listProblem([], TAGS)).toBeNull();
		expect(listProblem(commaList(typed(8)), TAGS)).toBeNull();
		expect(listProblem(commaList(`${typed(8)}, , `), TAGS)).toBeNull();
		expect(listProblem(commaList(typed(9)), TAGS)).toBe(
			"You can add up to 8 tags. You have 9."
		);
	});

	test("a tag that is too long is named", () => {
		const longest = "a".repeat(COMMUNITY_TAG_LENGTH);
		expect(listProblem(["ai", longest], TAGS)).toBeNull();
		expect(listProblem(["ai", `${longest}b`], TAGS)).toBe(
			`A tag can have up to 32 characters. "${longest}..." is too long.`
		);
	});
});
