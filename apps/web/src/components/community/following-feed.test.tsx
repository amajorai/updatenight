import { describe, expect, mock, test } from "bun:test";
import type { FollowingGroup, FollowSuggestion } from "@updatenight/types";
import { renderToStaticMarkup } from "react-dom/server";
import type { ApiMixedItem } from "./mixed-items";

// The hooks of next/navigation only work inside a running Next app.
mock.module("next/navigation", () => ({
	usePathname: () => "/",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { mixedKey, toMixedItems } = await import("./mixed-items");
const { MixedRows } = await import("./mixed-rows");
const { groupNames, groupTitle } = await import("./feed-group-row");
const { suggestionLine } = await import("./following-start");

const ROWS = [
	{ kind: "post", post: { id: "p1" } },
	{ kind: "news", story: { _id: "n1" } },
	{
		entry: { _id: "e1", kind: "tool", name: "Acme", slug: "acme" },
		kind: "entry",
	},
] as unknown as ApiMixedItem[];

const GROUP: FollowingGroup = {
	id: "e9",
	ids: ["e9", "e8", "e7"],
	itemKind: "entry",
	kind: "group",
	names: ["Alpha", "Beta", "Gamma"],
	topic: {
		key: "developer-tools",
		kind: "category",
		name: "Developer Tools",
	},
	total: 1204,
};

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

describe("a group of one topic", () => {
	test("has its own key next to the row it starts with", () => {
		expect(toMixedItems([GROUP]).map(mixedKey)).toEqual(["group-e9"]);
	});

	test("says how many and names a few", () => {
		expect(groupTitle(GROUP)).toBe("1,204 new tools");
		expect(groupTitle({ ...GROUP, itemKind: "news", total: 3 })).toBe(
			"3 new stories"
		);
		expect(groupNames(GROUP)).toBe("Alpha, Beta, Gamma and more");
		expect(groupNames({ ...GROUP, total: 3 })).toBe("Alpha, Beta, Gamma");
		expect(groupNames({ ...GROUP, names: ["Dana"], total: 3 })).toBe("Dana");
	});

	test("starts closed, under a line that opens the topic", () => {
		const html = renderToStaticMarkup(
			<MixedRows authenticated items={[GROUP]} />
		);
		expect(html).toContain('aria-expanded="false"');
		expect(html).toContain('href="/tools/category/developer-tools"');
		expect(html).toContain("Developer Tools");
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

	test("says that a topic is one", () => {
		const tag: FollowSuggestion = {
			followers: 0,
			key: "ai-agents",
			kind: "tag",
			name: "#ai-agents",
			summary: "",
		};
		expect(suggestionLine(tag)).toBe("Topic");
		expect(suggestionLine({ ...tag, kind: "category" })).toBe("Category");
		expect(suggestionLine({ ...tag, followers: 5 })).toBe("5 followers");
	});
});
