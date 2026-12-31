import { describe, expect, test } from "bun:test";
import {
	carryText,
	type DockPlace,
	dockTabs,
	draftScope,
	escapeStep,
	highlightParts,
	isTypingTarget,
	nextMode,
	promptText,
	replyChip,
	replyPayload,
	restAfterSend,
	searchPageHref,
	searchQuery,
	searchRows,
	stepRow,
} from "./composer-model";

const FEED: DockPlace = { kind: "feed" };
const POST: DockPlace = {
	focused: { handle: "ada", id: "p1", isReply: false },
	kind: "post",
};
const ITEM: DockPlace = {
	id: "n1",
	itemType: "news",
	kind: "item",
	label: "Bun 2.0 is out",
};

describe("tabs", () => {
	test("Post on the feed, Reply on a thread", () => {
		const labels = (place: DockPlace, signedIn: boolean) =>
			dockTabs(place, signedIn).map((tab) => tab.label);
		expect(labels(FEED, true)).toEqual(["Post", "Search", "AI"]);
		expect(labels(POST, true)).toEqual(["Reply", "Search", "AI"]);
		expect(labels(ITEM, true)).toEqual(["Reply", "Search", "AI"]);
	});

	test("a visitor has no AI tab", () => {
		expect(dockTabs(ITEM, false).map((tab) => tab.mode)).toEqual([
			"post",
			"search",
		]);
	});

	test("Tab and Shift+Tab step through, and leave past either end", () => {
		const tabs = dockTabs(FEED, true);
		expect(nextMode(tabs, "post", 1)).toBe("search");
		expect(nextMode(tabs, "search", 1)).toBe("ai");
		expect(nextMode(tabs, "ai", 1)).toBeNull();
		expect(nextMode(tabs, "ai", -1)).toBe("search");
		expect(nextMode(tabs, "search", -1)).toBe("post");
		expect(nextMode(tabs, "post", -1)).toBeNull();
	});
});

describe("words typed while a post is sent", () => {
	test("nothing stays when nothing was added", () => {
		expect(restAfterSend("Shipped it.", "Shipped it.")).toBe("");
		expect(restAfterSend("Shipped it.", "Shipped it. \n")).toBe("");
		expect(restAfterSend("Shipped it.", "")).toBe("");
	});

	test("words after the sent ones stay, without the sent ones", () => {
		expect(restAfterSend("Shipped it.", "Shipped it.\n\nNext up: search")).toBe(
			"Next up: search"
		);
		expect(restAfterSend("- one", "- one\n- two")).toBe("- two");
	});

	test("changed words stay as they are", () => {
		expect(restAfterSend("Shipped it.", "We shipped it.")).toBe(
			"We shipped it."
		);
		expect(restAfterSend("Shipped it.", "Something else")).toBe(
			"Something else"
		);
	});
});

describe("prompt", () => {
	test("says where the words go", () => {
		expect(promptText(FEED, "post", true)).toBe("What are you working on?");
		expect(promptText(POST, "post", true)).toBe("Reply to @ada");
		expect(promptText(ITEM, "post", true)).toBe("Reply to Bun 2.0 is out");
		expect(promptText(POST, "search", true)).toBe(
			"Search posts, people and projects"
		);
		expect(promptText(POST, "ai", true)).toBe("Ask Update Night");
	});

	test("asks visitors to sign in", () => {
		expect(promptText(FEED, "post", false)).toBe("Sign in to post");
		expect(promptText(POST, "post", false)).toBe("Sign in to reply to @ada");
		expect(promptText(FEED, "search", false)).toBe(
			"Search posts, people and projects"
		);
	});
});

describe("reply target", () => {
	test("a post page always answers something", () => {
		expect(replyChip(POST, null)).toEqual({ handle: "ada", removable: false });
		expect(replyChip(POST, { handle: "ada", id: "p1" })).toEqual({
			handle: "ada",
			removable: false,
		});
		expect(replyChip(POST, { handle: "ben", id: "r2" })).toEqual({
			handle: "ben",
			removable: true,
		});
	});

	test("no chip on the feed or an item until a reply is picked", () => {
		expect(replyChip(FEED, null)).toBeNull();
		expect(replyChip(ITEM, null)).toBeNull();
		expect(replyChip(ITEM, { handle: "ben", id: "r2" })?.removable).toBe(true);
	});

	test("the payload follows the chip", () => {
		expect(replyPayload(FEED, null)).toBeNull();
		expect(replyPayload(POST, null)).toEqual({ replyToId: "p1" });
		expect(replyPayload(POST, { handle: "ben", id: "r2" })).toEqual({
			replyToId: "r2",
		});
		expect(replyPayload(ITEM, null)).toEqual({
			target: { itemId: "n1", itemType: "news" },
		});
	});
});

describe("draft scope", () => {
	test("one draft per place", () => {
		expect(draftScope(FEED)).toBe("feed");
		expect(draftScope(POST)).toBe("post:p1");
		expect(
			draftScope({
				focused: { handle: "ben", id: "r2", isReply: true },
				kind: "post",
			})
		).toBe("reply:r2");
		expect(draftScope(ITEM)).toBe("item:news:n1");
	});
});

describe("escape", () => {
	test("closes the innermost thing first", () => {
		const all = { chipRemovable: true, expanded: true, panelOpen: true };
		expect(escapeStep(all)).toBe("panel");
		expect(escapeStep({ ...all, panelOpen: false })).toBe("chip");
		expect(
			escapeStep({ chipRemovable: false, expanded: true, panelOpen: false })
		).toBe("collapse");
		expect(
			escapeStep({ chipRemovable: false, expanded: false, panelOpen: false })
		).toBe("blur");
	});
});

describe("slash shortcut", () => {
	test("is typed, not taken, inside a field", () => {
		expect(isTypingTarget({ tagName: "INPUT" })).toBe(true);
		expect(isTypingTarget({ tagName: "textarea" })).toBe(true);
		expect(isTypingTarget({ isContentEditable: true, tagName: "DIV" })).toBe(
			true
		);
		expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
		expect(isTypingTarget(null)).toBe(false);
	});
});

describe("search text", () => {
	test("searches from two characters, trimmed and capped", () => {
		expect(searchQuery(" b ")).toBeNull();
		expect(searchQuery("  bun   test ")).toBe("bun test");
		expect(searchQuery("x".repeat(300))?.length).toBe(200);
	});

	test("cuts before an emoji, never through it", () => {
		const letters = "x".repeat(199);
		expect(searchQuery(`${letters}😀`)).toBe(letters);
		expect(searchPageHref(searchQuery(`${letters}😀`) ?? "")).toBe(
			`/search?q=${letters}`
		);
		// An emoji made of several, and a flag, go as a whole too.
		const fewer = "x".repeat(195);
		expect(searchQuery(`${fewer}👨‍👩‍👧‍👦`)).toBe(fewer);
		expect(searchQuery(`${"x".repeat(198)}🇸🇬`)).toBe("x".repeat(198));
	});

	test("keeps an emoji that just fits", () => {
		const fits = `${"x".repeat(198)}😀`;
		expect(searchQuery(fits)).toBe(fits);
		expect(searchQuery(`${fits}more`)).toBe(fits);
	});

	test("still cuts a text that is one endless character", () => {
		expect(searchQuery(`e${"\u0301".repeat(300)}`)).toHaveLength(200);
	});

	test("links to the full search page", () => {
		expect(searchPageHref(" bun & node ")).toBe("/search?q=bun%20%26%20node");
	});

	test("marks the matching words", () => {
		expect(highlightParts("Shipped Bun today with bun test", "bun")).toEqual([
			{ match: false, text: "Shipped " },
			{ match: true, text: "Bun" },
			{ match: false, text: " today with " },
			{ match: true, text: "bun" },
			{ match: false, text: " test" },
		]);
		expect(highlightParts("a (b) c", "(b)")).toEqual([
			{ match: false, text: "a " },
			{ match: true, text: "(b)" },
			{ match: false, text: " c" },
		]);
		expect(highlightParts("plain", "x")).toEqual([
			{ match: false, text: "plain" },
		]);
	});
});

describe("switching tabs", () => {
	const NOTHING = { postText: "", query: "", question: "" };
	const KEPT = { postText: null, query: "", question: "" };

	test("words become the query, on one line", () => {
		const words = "Shipped\nthe  thing";
		const query = "Shipped the thing";
		expect(
			carryText({ ...NOTHING, from: "post", postText: words, to: "search" })
		).toEqual({ ...KEPT, query });
		expect(
			carryText({ ...NOTHING, from: "ai", question: words, to: "search" })
		).toEqual({ ...KEPT, query, question: words });
	});

	test("a long text is cut before an emoji", () => {
		const letters = "x".repeat(199);
		const long = `${letters}😀`;
		expect(
			carryText({ ...NOTHING, from: "post", postText: long, to: "search" })
		).toEqual({ ...KEPT, query: letters });
	});

	test("an empty tab carries nothing", () => {
		expect(
			carryText({
				from: "post",
				postText: " ",
				query: "bun",
				question: "why?",
				to: "search",
			})
		).toEqual({ postText: null, query: "bun", question: "why?" });
	});

	test("a query or a question fills only an empty post", () => {
		expect(
			carryText({ ...NOTHING, from: "search", query: "bun", to: "post" })
		).toEqual({ ...KEPT, postText: "bun", query: "bun" });
		expect(
			carryText({
				...NOTHING,
				from: "ai",
				postText: "my draft",
				question: "why?",
				to: "post",
			})
		).toEqual({ ...KEPT, question: "why?" });
	});

	test("words fill only an empty question", () => {
		expect(
			carryText({ ...NOTHING, from: "search", query: "bun", to: "ai" })
		).toEqual({ ...KEPT, query: "bun", question: "bun" });
		expect(
			carryText({
				...NOTHING,
				from: "post",
				postText: "my draft",
				question: "why?",
				to: "ai",
			})
		).toEqual({ ...KEPT, question: "why?" });
	});
});

describe("search rows", () => {
	const author = { handle: "ada", name: "Ada" };
	test("groups in order, three each, then See all", () => {
		const rows = searchRows({
			people: [{ handle: "ada", name: "Ada" }],
			posts: ["a", "b", "c", "d"].map((id) => ({
				author,
				createdAt: "2026-12-01T00:00:00.000Z",
				excerpt: "bun",
				id,
			})),
			projects: [{ href: "/tools/bun", id: "e1", name: "Bun" }],
			q: "bun",
			replies: [],
		});
		expect(rows.map((row) => row.id)).toEqual([
			"post-a",
			"post-b",
			"post-c",
			"person-ada",
			"project-e1",
			"all",
		]);
		expect(rows.at(-1)?.href).toBe("/search?q=bun");
		expect(rows[3]?.href).toBe("/people/ada");
	});

	test("Up and Down wrap and start from the box", () => {
		expect(stepRow(-1, 4, 1)).toBe(0);
		expect(stepRow(-1, 4, -1)).toBe(3);
		expect(stepRow(3, 4, 1)).toBe(0);
		expect(stepRow(0, 4, -1)).toBe(3);
		expect(stepRow(-1, 0, 1)).toBe(-1);
	});
});
