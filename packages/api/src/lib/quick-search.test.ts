import { describe, expect, it } from "bun:test";
import {
	containsPattern,
	firstRows,
	quickExcerpt,
	replyParentIds,
	titlesOf,
	toQuickPerson,
	toQuickPost,
	toQuickProject,
	toQuickReply,
} from "./quick-search.ts";

const ROW = {
	_id: { toString: () => "post-1" },
	authorHandle: "ada",
	authorName: "Ada",
	body: "Hello",
	createdAt: new Date("2026-12-01T08:00:00Z"),
};

describe("quickExcerpt", () => {
	it("turns links into their text, drops marks and folds spaces", () => {
		expect(
			quickExcerpt(
				"# Title\n\n**bold** and `code`  [a link](https://x.test) > quote"
			)
		).toBe("Title bold and code a link quote");
	});

	it("keeps tags and names that hold a markdown mark", () => {
		expect(quickExcerpt("#agents in C# with snake_case")).toBe(
			"#agents in C# with snake_case"
		);
		expect(quickExcerpt("## Notes\n\n_One_ **_two_** #mcp")).toBe(
			"Notes One two #mcp"
		);
	});

	it("cuts a long body at a word and marks the cut", () => {
		const body = `${"word ".repeat(40)}end`;
		const excerpt = quickExcerpt(body);

		expect(excerpt.length).toBeLessThanOrEqual(140);
		expect(excerpt.endsWith("word...")).toBe(true);
		expect(quickExcerpt(body, 60).length).toBeLessThanOrEqual(60);
	});

	it("cuts a body without spaces where it must", () => {
		expect(quickExcerpt("x".repeat(80), 60)).toBe(`${"x".repeat(57)}...`);
	});
});

describe("containsPattern", () => {
	it("drops the start anchor of a prefix pattern", () => {
		expect(containsPattern("^pixel\\.art")).toBe("pixel\\.art");
		expect(containsPattern("pixel")).toBe("pixel");
	});
});

describe("rows", () => {
	it("answers a post with its author, time, excerpt and id", () => {
		expect(toQuickPost(ROW)).toEqual({
			author: { handle: "ada", name: "Ada" },
			createdAt: "2026-12-01T08:00:00.000Z",
			excerpt: "Hello",
			id: "post-1",
		});
	});

	it("names a reply by its post, else by its thread, else leaves it out", () => {
		const titles = titlesOf([
			{ _id: "parent", body: "The *parent* post" },
			{ _id: "root", body: "The root post" },
		]);
		const reply = { ...ROW, replyToId: "parent", rootId: "root" };

		expect(toQuickReply(reply, titles)?.onTitle).toBe("The parent post");
		expect(toQuickReply({ ...reply, replyToId: "gone" }, titles)?.onTitle).toBe(
			"The root post"
		);
		expect(
			toQuickReply({ ...reply, replyToId: "gone", rootId: "gone" }, titles)
		).toBeNull();
		expect(toQuickReply(ROW, titles)).toBeNull();
	});

	it("lists the post and thread ids of replies once", () => {
		expect(
			replyParentIds([
				{ ...ROW, replyToId: "a", rootId: "b" },
				{ ...ROW, replyToId: "b", rootId: "b" },
				{ ...ROW, replyToId: null, rootId: null },
			])
		).toEqual(["a", "b"]);
	});

	it("answers a person with the handle and the name only", () => {
		expect(
			toQuickPerson({
				displayName: "Ada",
				handle: "ada",
				email: "ada@example.test",
				userId: "user-1",
			} as Parameters<typeof toQuickPerson>[0])
		).toEqual({ handle: "ada", name: "Ada" });
		expect(toQuickPerson({ displayName: "", handle: "ben" })).toEqual({
			handle: "ben",
			name: "ben",
		});
	});

	it("answers a project with the path of its page, or null without one", () => {
		expect(
			toQuickProject({
				_id: "e1",
				github: { stars: 7 },
				kind: "tool",
				name: "Bun",
				slug: "bun",
			})
		).toEqual({
			href: "/tools/bun",
			id: "e1",
			logo: null,
			name: "Bun",
			stars: 7,
		});
		expect(
			toQuickProject({
				_id: "e2",
				componentLibrarySlug: "shadcn-ui",
				componentSlug: "button",
				kind: "component",
				logo: "https://img.test/l.png",
				name: "Button",
				slug: "button",
			})
		).toEqual({
			href: "/libraries/shadcn-ui/button",
			id: "e2",
			logo: "https://img.test/l.png",
			name: "Button",
		});
		expect(
			toQuickProject({
				_id: "e3",
				kind: "component",
				name: "Lost",
				slug: "lost",
			})
		).toBeNull();
	});

	it("keeps the first 3 rows that are there", () => {
		expect(firstRows([1, null, 2, 3, null, 4])).toEqual([1, 2, 3]);
	});
});
