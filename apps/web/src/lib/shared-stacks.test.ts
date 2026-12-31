import { describe, expect, it } from "bun:test";
import type { SharedStackSummary } from "@updatenight/types/stack";
import { ApiError, OfflineError } from "./api-error";
import {
	type CatalogCartItem,
	createCatalogCartItem,
	type NewCatalogCartItem,
} from "./catalog-cart";
import {
	addAllMessage,
	defaultStackTitle,
	groupStackItems,
	isNoteOpen,
	isPromptCopied,
	leftOutMessage,
	planAddAll,
	sharedStackItemsFromCart,
	stackDetailChanges,
	stackErrorMessage,
	stackItemCount,
	stackShareText,
	stacksWithout,
	stacksWithUpdated,
} from "./shared-stacks";

const ID_A = "64a0000000000000000000a1";
const ID_B = "64a0000000000000000000b2";
const ID_C = "64a0000000000000000000c3";

function cartItem(
	kind: CatalogCartItem["kind"],
	entryId: string,
	patch: Partial<CatalogCartItem> = {}
): CatalogCartItem {
	return {
		...createCatalogCartItem({
			href: `/tools/${entryId}`,
			id: `${kind}:${entryId}`,
			kind,
			name: `Entry ${entryId}`,
			tagline: "A tagline",
		}),
		...patch,
	};
}

function newItem(id: string): NewCatalogCartItem {
	return {
		href: `/tools/${id}`,
		id: `tool:${id}`,
		kind: "tool",
		name: id,
		tagline: "",
	};
}

describe("leftOutMessage", () => {
	it("says how many items the shared stack does not hold", () => {
		expect(leftOutMessage(3, 2)).toBe(
			"1 item was left out because it is no longer in the catalog."
		);
		expect(leftOutMessage(5, 2)).toBe(
			"3 items were left out because they are no longer in the catalog."
		);
	});

	it("says nothing when every item was kept", () => {
		expect(leftOutMessage(3, 3)).toBe("");
	});
});

describe("sharedStackItemsFromCart", () => {
	it("shares the selected items as the kind and id of their entries", () => {
		expect(
			sharedStackItemsFromCart([
				cartItem("tool", ID_A),
				cartItem("mcp", ID_B, { selected: false }),
				cartItem("component-library", ID_C),
			])
		).toEqual([
			{ id: ID_A, kind: "tool" },
			{ id: ID_C, kind: "component-library" },
		]);
	});

	it("never passes on the notes written for the agent", () => {
		const shared = sharedStackItemsFromCart([
			cartItem("tool", ID_A, { instructions: "Keep this between us." }),
		]);
		expect(JSON.stringify(shared)).not.toContain("between us");
		expect(Object.keys(shared[0] ?? {}).toSorted()).toEqual(["id", "kind"]);
	});

	it("leaves out an item whose id is not a catalog entry of its kind", () => {
		expect(
			sharedStackItemsFromCart([
				cartItem("tool", "astro"),
				cartItem("tool", ID_A, { id: `skill:${ID_A}` }),
				cartItem("skill", ID_B.toUpperCase()),
			])
		).toEqual([{ id: ID_B, kind: "skill" }]);
	});
});

describe("defaultStackTitle", () => {
	it.each([
		["Ada Lovelace", "Ada's stack"],
		["  Ada  ", "Ada's stack"],
		["", "My stack"],
		["   ", "My stack"],
		[null, "My stack"],
		[undefined, "My stack"],
		["x".repeat(90), "My stack"],
	])("titles the stack of %p as %p", (name, title) => {
		expect(defaultStackTitle(name)).toBe(title);
	});
});

describe("groupStackItems", () => {
	it("groups by kind in the order of the page and keeps the order inside", () => {
		const groups = groupStackItems([
			{ kind: "component", name: "Button" },
			{ kind: "tool", name: "Astro" },
			{ kind: "mcp", name: "Harbor" },
			{ kind: "tool", name: "Bun" },
		] as const);
		expect(groups.map((group) => group.title)).toEqual([
			"Tools",
			"MCP servers",
			"Components",
		]);
		expect(groups[0]?.items.map((item) => item.name)).toEqual(["Astro", "Bun"]);
	});

	it("has no group for an empty stack", () => {
		expect(groupStackItems([])).toEqual([]);
	});
});

describe("planAddAll", () => {
	it("adds what is new and counts what is there already", () => {
		const plan = planAddAll(
			[newItem("a"), newItem("b"), newItem("c")],
			[{ id: "tool:b" }]
		);
		expect(plan.add.map((item) => item.id)).toEqual(["tool:a", "tool:c"]);
		expect(plan.already).toBe(1);
		expect(plan.noRoom).toBe(0);
	});

	it("stops at the limit of the Stack", () => {
		const plan = planAddAll(
			[newItem("a"), newItem("b"), newItem("c")],
			[{ id: "tool:x" }, { id: "tool:y" }],
			3
		);
		expect(plan.add.map((item) => item.id)).toEqual(["tool:a"]);
		expect(plan.noRoom).toBe(2);
	});

	it("adds an item that is listed twice only once", () => {
		const plan = planAddAll([newItem("a"), newItem("a")], []);
		expect(plan.add).toHaveLength(1);
		expect(plan.already).toBe(1);
	});
});

describe("addAllMessage", () => {
	it.each([
		[{ add: [1, 2], already: 0, noRoom: 0 }, "Added 2 items to your stack."],
		[
			{ add: [1], already: 2, noRoom: 0 },
			"Added 1 item to your stack. 2 already there.",
		],
		[
			{ add: [], already: 3, noRoom: 0 },
			"Everything here is in your stack already.",
		],
		[
			{ add: [1], already: 0, noRoom: 1 },
			"Added 1 item to your stack. Your stack is full, so 1 item did not fit.",
		],
		[
			{ add: [], already: 1, noRoom: 2 },
			"1 already there. Your stack is full, so 2 items did not fit.",
		],
	])("says what happened for %j", (plan, message) => {
		expect(addAllMessage(plan)).toBe(message);
	});
});

describe("stack labels", () => {
	it("counts items in words", () => {
		expect(stackItemCount(1)).toBe("1 item");
		expect(stackItemCount(12)).toBe("12 items");
	});
});

describe("stackShareText", () => {
	it("says whose stack it is and how much is in it, on one line", () => {
		expect(
			stackShareText({
				itemCount: 8,
				ownerName: "Ada Lovelace",
				title: "Ada's  stack\nfor agents",
			})
		).toBe("Ada's stack for agents by Ada Lovelace, 8 items on Update Night.");
	});

	it("stays short enough to post", () => {
		const text = stackShareText({
			itemCount: 1,
			ownerName: "n".repeat(120),
			title: "t".repeat(80),
		});
		expect(text.length).toBeLessThanOrEqual(200);
	});
});

describe("stackErrorMessage", () => {
	it.each([
		[400, "None of these items are in the catalog any more."],
		[401, "Sign in to share a stack."],
		[403, "Only the owner can change this stack."],
		[404, "This stack no longer exists."],
		[409, "You can share up to 50 stacks. Delete one to share another."],
		[429, "Too many changes in a short time. Try again in a while."],
		[500, "Could not share."],
	])("explains a %i answer", (status, message) => {
		expect(
			stackErrorMessage(new ApiError(status, "/api/stacks"), "Could not share.")
		).toBe(message);
	});

	it("says when there is no connection, and falls back otherwise", () => {
		const offline = new OfflineError("/api/stacks");
		expect(stackErrorMessage(offline, "Could not share.")).toBe(
			offline.message
		);
		expect(stackErrorMessage(new Error("boom"), "Could not share.")).toBe(
			"Could not share."
		);
	});
});

describe("stackDetailChanges", () => {
	const shown = { description: "For the web", listed: true, title: "My stack" };

	it("sends only what was changed in the form", () => {
		expect(stackDetailChanges(shown, { ...shown, title: "New" })).toEqual({
			title: "New",
		});
		expect(stackDetailChanges(shown, { ...shown, listed: false })).toEqual({
			listed: false,
		});
		expect(stackDetailChanges(shown, { ...shown, description: "" })).toEqual({
			description: "",
		});
	});

	it("sends nothing when nothing was changed", () => {
		expect(stackDetailChanges(shown, shown)).toBeNull();
		expect(
			stackDetailChanges(shown, { ...shown, title: " My stack " })
		).toBeNull();
	});
});

describe("isNoteOpen", () => {
	it("shows a note with text until the person closes it", () => {
		expect(isNoteOpen(undefined, "Use v2")).toBe(true);
		expect(isNoteOpen(undefined, "")).toBe(false);
		expect(isNoteOpen(false, "Use v2")).toBe(false);
	});

	it("stays open while its text is replaced", () => {
		expect(isNoteOpen(true, "")).toBe(true);
	});
});

describe("isPromptCopied", () => {
	it("is true only for the prompt that was copied", () => {
		expect(isPromptCopied(null, "")).toBe(false);
		expect(isPromptCopied("Use Bun", "Use Bun")).toBe(true);
		expect(isPromptCopied("Use Bun", "Use Bun and Astro")).toBe(false);
	});
});

describe("the owner's list of shared stacks", () => {
	const stack = (id: string, title = id) =>
		({ id, title }) as SharedStackSummary;
	const titles = (stacks: SharedStackSummary[]) =>
		stacks.map(({ title }) => title);

	it("puts an updated stack first", () => {
		expect(
			titles(stacksWithUpdated([stack("a"), stack("b")], stack("b", "New")))
		).toEqual(["New", "a"]);
	});

	it("does not bring back a stack deleted during its update", () => {
		const left = stacksWithout([stack("a"), stack("b")], "b");
		expect(titles(stacksWithUpdated(left, stack("b", "New")))).toEqual(["a"]);
	});
});
