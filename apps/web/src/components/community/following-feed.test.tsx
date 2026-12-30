import { describe, expect, mock, test } from "bun:test";
import type { FollowSuggestion } from "@updatenight/types";
import type { ApiMixedItem } from "./mixed-rows";

// The hooks of next/navigation only work inside a running Next app.
mock.module("next/navigation", () => ({
	usePathname: () => "/",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { mixedKey, toMixedItems } = await import("./mixed-rows");
const { suggestionLine } = await import("./following-start");

const ROWS = [
	{ kind: "post", post: { id: "p1" } },
	{ kind: "news", story: { _id: "n1" } },
	{
		entry: { _id: "e1", kind: "tool", name: "Acme", slug: "acme" },
		kind: "entry",
	},
] as unknown as ApiMixedItem[];

const PERSON: FollowSuggestion = {
	followers: 2,
	key: "dana",
	kind: "person",
	name: "Dana",
	summary: "",
};

describe("the rows of a mixed tab", () => {
	test("each kind has its own key, in the order of the API", () => {
		expect(toMixedItems(ROWS).map(mixedKey)).toEqual([
			"post-p1",
			"news-n1",
			"entry-e1",
		]);
	});

	test("an answer without a list is an error, not an empty tab", () => {
		expect(() => toMixedItems(undefined as never)).toThrow();
	});
});

describe("suggestionLine", () => {
	test("says what they do when they said it", () => {
		expect(suggestionLine({ ...PERSON, summary: "Builds tools" })).toBe(
			"Builds tools"
		);
	});

	test("else counts the followers, and never shows a zero", () => {
		expect(suggestionLine(PERSON)).toBe("2 followers");
		expect(suggestionLine({ ...PERSON, followers: 0 })).toBe("@dana");
	});
});
