import { describe, expect, it } from "bun:test";
import {
	countOfEverything,
	DIRECTORY_TYPES,
	directoryHref,
	directorySorts,
	emptyDirectoryTitle,
	parseComponentsView,
	parseDirectorySort,
	parseDirectoryType,
} from "./directory";

describe("the Agents type", () => {
	it("has its own address and the usual orders", () => {
		expect(parseDirectoryType("agents").label).toBe("Agents");
		expect(
			directoryHref({ type: "agents", category: "Coding", q: "cli" })
		).toBe("/directory?type=agents&category=Coding&q=cli");
		expect(parseDirectorySort("agents", "libraries", "stars")).toBe("stars");
	});

	it("is not counted twice in the count of everything", () => {
		const counts = Object.fromEntries(
			DIRECTORY_TYPES.map(({ id }) => [id, id === "all" ? undefined : 10])
		);
		expect(countOfEverything(counts)).toBe(40);
		expect(countOfEverything({ ...counts, agents: undefined })).toBe(40);
		expect(countOfEverything({ ...counts, mcp: undefined })).toBeUndefined();
	});
});

describe("the Components views", () => {
	it("lists libraries unless every component is asked for", () => {
		expect(parseComponentsView("components", undefined)).toBe("libraries");
		expect(parseComponentsView("components", "libraries")).toBe("libraries");
		expect(parseComponentsView("components", "all")).toBe("all");
	});

	it("has every component on the Components type only", () => {
		expect(parseComponentsView("tools", "all")).toBe("libraries");
		expect(parseComponentsView("all", "all")).toBe("libraries");
	});
});

describe("the order of a directory list", () => {
	it("opens newest first, and every component mixed", () => {
		expect(parseDirectorySort("tools", "libraries", undefined)).toBe("newest");
		expect(parseDirectorySort("components", "libraries", undefined)).toBe(
			"newest"
		);
		expect(parseDirectorySort("components", "all", undefined)).toBe("mix");
	});

	it("takes only an order the view offers", () => {
		expect(parseDirectorySort("components", "libraries", "stars")).toBe(
			"stars"
		);
		expect(parseDirectorySort("components", "all", "updated")).toBe("updated");
		// Single components have no stars; libraries have no mix.
		expect(parseDirectorySort("components", "all", "stars")).toBe("mix");
		expect(parseDirectorySort("components", "libraries", "mix")).toBe("newest");
		expect(parseDirectorySort("tools", "libraries", "random")).toBe("newest");
		expect(directorySorts("components", "all")).not.toContain("stars");
	});
});

describe("the order of a search", () => {
	it("opens with the best match, in every view", () => {
		for (const [type, view] of [
			["all", "libraries"],
			["tools", "libraries"],
			["components", "all"],
		] as const) {
			expect(parseDirectorySort(type, view, undefined, "claude code")).toBe(
				"best"
			);
			expect(directorySorts(type, view)).not.toContain("best");
		}
		expect(parseDirectorySort("tools", "libraries", "newest", "claude")).toBe(
			"newest"
		);
	});

	it("has no best match without a search", () => {
		expect(parseDirectorySort("tools", "libraries", "best")).toBe("newest");
		expect(parseDirectorySort("components", "all", "best", " ")).toBe("mix");
	});

	it("names newest first in a link, and leaves the best match out", () => {
		expect(directoryHref({ q: "claude", sort: "best" })).toBe(
			"/directory?q=claude"
		);
		expect(directoryHref({ q: "claude", sort: "newest" })).toBe(
			"/directory?q=claude&sort=newest"
		);
		// The link that clears the search.
		expect(directoryHref({ type: "tools", sort: "best" })).toBe(
			"/directory?type=tools"
		);
	});
});

describe("the words of an empty list", () => {
	const list = { noun: "tools", page: 1, total: 0 };

	it("names a category only when one is chosen", () => {
		expect(emptyDirectoryTitle(list)).toBe("No tools here yet.");
		expect(emptyDirectoryTitle({ ...list, category: "Design" })).toBe(
			"No tools in this category yet."
		);
		expect(emptyDirectoryTitle({ ...list, q: "zzz" })).toBe(
			'Nothing matches "zzz" here yet.'
		);
	});

	it("does not call a page past the last one an empty list", () => {
		const past = "This list ends before page 900.";
		expect(emptyDirectoryTitle({ ...list, page: 900, total: 70 })).toBe(past);
		expect(
			emptyDirectoryTitle({ ...list, page: 900, q: "agent", total: 70 })
		).toBe(past);
		expect(emptyDirectoryTitle({ ...list, page: 900 })).toBe(
			"No tools here yet."
		);
	});
});

describe("directoryHref", () => {
	it("carries a chosen order and leaves out the one a view opens in", () => {
		expect(directoryHref({ type: "components", sort: "updated" })).toBe(
			"/directory?type=components&sort=updated"
		);
		expect(directoryHref({ type: "components", sort: "newest" })).toBe(
			"/directory?type=components"
		);
		expect(
			directoryHref({
				type: "components",
				view: "all",
				sort: "newest",
				page: 2,
			})
		).toBe("/directory?type=components&view=all&sort=newest&page=2");
		expect(
			directoryHref({ type: "components", view: "all", sort: "mix" })
		).toBe("/directory?type=components&view=all");
		expect(directoryHref({ sort: "stars", q: "auth" })).toBe(
			"/directory?q=auth&sort=stars"
		);
	});

	it("drops an order the other view does not offer", () => {
		expect(
			directoryHref({ type: "components", view: "all", sort: "stars" })
		).toBe("/directory?type=components&view=all");
		expect(directoryHref({ type: "tools", sort: "mix" })).toBe(
			"/directory?type=tools"
		);
	});

	it("leaves the default view out of the address", () => {
		expect(directoryHref({ type: "components", view: "libraries" })).toBe(
			"/directory?type=components"
		);
	});

	it("carries the view of every component with the search and the page", () => {
		expect(
			directoryHref({ type: "components", view: "all", q: "button", page: 2 })
		).toBe("/directory?type=components&view=all&q=button&page=2");
	});

	it("drops the category from the list of every component", () => {
		expect(
			directoryHref({ type: "components", view: "all", category: "Design" })
		).toBe("/directory?type=components&view=all");
	});

	it("ignores the view on other types", () => {
		expect(directoryHref({ type: "tools", view: "all", category: "AI" })).toBe(
			"/directory?type=tools&category=AI"
		);
	});
});
