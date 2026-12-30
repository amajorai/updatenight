import { describe, expect, test } from "bun:test";
import {
	COMMUNITY_LINK_LENGTH,
	COMMUNITY_MAX_TAGS,
	COMMUNITY_TAG_LENGTH,
} from "@updatenight/types/community-limits";
import { commaList, linkProblem, listHint, listProblem } from "./form-values";

const TAGS = { max: COMMUNITY_MAX_TAGS, noun: "tag" };

/** What someone types for `count` tags. */
function typed(count: number): string {
	return Array.from({ length: count }, (_, index) => `tag ${index + 1}`).join(
		", "
	);
}

describe("links", () => {
	test("a web address and no address are fine", () => {
		for (const link of [undefined, "", "https://a.dev/x?y=1", "http://a.dev"]) {
			expect(linkProblem(link, "website link")).toBeNull();
		}
	});

	test("any other says which link it is and what is wrong", () => {
		expect(linkProblem("a.dev", "website link")).toBe(
			"The website link is not a whole web address."
		);
		for (const link of ["ftp://a.dev", "mailto:me@a.dev"]) {
			expect(linkProblem(link, "registration link")).toBe(
				"The registration link must start with https:// or http://."
			);
		}
		expect(linkProblem("https://me:key@a.dev", "website link")).toBe(
			"The website link cannot have a username or password in it."
		);
	});

	test("the longest link is fine, one more character is not", () => {
		const longest = "https://a.dev/".padEnd(COMMUNITY_LINK_LENGTH, "a");
		expect(linkProblem(longest, "website link")).toBeNull();
		expect(linkProblem(`${longest}a`, "website link")).toBe(
			"The website link is too long. It can have up to 2048 characters."
		);
	});
});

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
