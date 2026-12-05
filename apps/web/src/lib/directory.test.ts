import { describe, expect, it } from "bun:test";
import {
	directoryHref,
	directorySorts,
	parseComponentsView,
	parseDirectorySort,
} from "./directory";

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
