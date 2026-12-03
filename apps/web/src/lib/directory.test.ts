import { describe, expect, it } from "bun:test";
import { directoryHref, parseComponentsView } from "./directory";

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

describe("directoryHref", () => {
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
