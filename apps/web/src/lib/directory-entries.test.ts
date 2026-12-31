import { describe, expect, it } from "bun:test";
import { AGENT_SLUGS } from "./agents/registry";
import { entryHref } from "./catalog-entry";
import {
	type ApiEntry,
	categorySponsorsOf,
	componentsQuery,
	directoryTypeQuery,
	entriesQuery,
	sortDirectoryPage,
	toEntry,
	toListedComponent,
} from "./directory-entries";

const component: ApiEntry = {
	_id: "c1",
	kind: "component",
	slug: "lib-1-marquee",
	name: "Marquee",
	tagline: "A scrolling row",
	pricing: "free",
	componentLibrarySlug: "magic-ui",
	componentSlug: "marquee",
	componentPreview: { type: "image", url: "https://cdn.example.com/m.webp" },
};

describe("the list of agents", () => {
	it("asks for the tools the registry names, and for no other type", () => {
		const query = entriesQuery({ ...directoryTypeQuery("agents"), limit: 48 });
		const params = new URL(query, "https://example.test").searchParams;
		expect(params.get("kind")).toBe("tool");
		expect(params.get("slugs")?.split(",")).toEqual([...AGENT_SLUGS]);
		// The list API takes up to 4000 characters and 200 slugs.
		expect(params.get("slugs")?.length).toBeLessThan(4000);
		expect(AGENT_SLUGS.length).toBeLessThanOrEqual(200);
		expect(directoryTypeQuery("tools")).toEqual({ kind: "tool" });
		expect(directoryTypeQuery("all")).toEqual({ kind: undefined });
	});

	it("opens each agent's own page and shows nothing else", () => {
		const tool = (slug: string) =>
			toEntry({ ...component, _id: slug, kind: "tool", slug });
		const shown = sortDirectoryPage("agents", [
			tool("codex-cli"),
			tool("claude-code"),
			tool("some-library"),
		]);
		expect(shown.map(entryHref)).toEqual(["/agents/codex-cli"]);
		expect(
			sortDirectoryPage("tools", [tool("codex-cli")]).map(entryHref)
		).toEqual(["/tools/codex-cli"]);
	});
});

describe("the list of every component", () => {
	it("asks for single components in the mixed order", () => {
		expect(componentsQuery({ page: 3, q: "card" })).toBe(
			"/api/entries?kind=component&q=card&sort=mix&limit=48&page=3"
		);
	});

	it("asks for another order when one is chosen", () => {
		expect(componentsQuery({ page: 1, sort: "updated" })).toBe(
			"/api/entries?kind=component&sort=updated&limit=48"
		);
		// Newest first is the list API's own order: nothing to ask for.
		expect(componentsQuery({ page: 1, sort: "newest" })).toBe(
			"/api/entries?kind=component&limit=48"
		);
		expect(
			entriesQuery({ kind: "component-library", sort: "stars", limit: 48 })
		).toBe("/api/entries?kind=component-library&sort=stars&limit=48");
	});

	it("names every order of a search but the best match, which opens it", () => {
		const search = { kind: "tool", limit: 48, q: "claude code" } as const;
		const plain = "/api/entries?kind=tool&q=claude+code";
		expect(entriesQuery({ ...search, sort: "best" })).toBe(`${plain}&limit=48`);
		expect(entriesQuery({ ...search, sort: "newest" })).toBe(
			`${plain}&sort=newest&limit=48`
		);
		expect(componentsQuery({ page: 1, q: "card", sort: "best" })).toBe(
			"/api/entries?kind=component&q=card&limit=48"
		);
	});

	it("knows when a component and when a repository last changed", () => {
		expect(
			toEntry({ ...component, componentChangedAt: "2026-12-02T01:00:00.000Z" })
				.changedAt
		).toBe("2026-12-02T01:00:00.000Z");
		expect(
			toEntry({
				...component,
				kind: "component-library",
				componentChangedAt: undefined,
				github: { pushedAt: "2026-12-01T08:30:00.000Z", stars: 12 },
			}).changedAt
		).toBe("2026-12-01T08:30:00.000Z");
		expect(toEntry(component).changedAt).toBeUndefined();
		expect(
			toEntry({ ...component, componentChangedAt: "soon" }).changedAt
		).toBeUndefined();
	});

	it("leads with pictured libraries only in the order the list opens in", () => {
		const plain = { ...toEntry(component), _id: "plain", libraryShots: [] };
		const pictured = {
			...toEntry(component),
			_id: "pictured",
			libraryShots: [
				{
					background: "#ffffff",
					name: "Card",
					url: "https://cdn.example.com/c.webp",
				},
			],
		};
		const ids = (sort?: "newest" | "updated" | "stars") =>
			sortDirectoryPage("components", [plain, pictured], sort).map(
				(entry) => entry._id
			);
		expect(ids()).toEqual(["pictured", "plain"]);
		expect(ids("updated")).toEqual(["plain", "pictured"]);
		expect(ids("stars")).toEqual(["plain", "pictured"]);
	});

	it("keeps what the card needs to show and link the component", () => {
		const { entry } = toListedComponent(component);
		expect(entry.componentLibrarySlug).toBe("magic-ui");
		expect(entry.componentSlug).toBe("marquee");
		expect(entry.componentPreview).toEqual(component.componentPreview);
	});

	it("names the library under the card, not a maker on it", () => {
		const listed = toListedComponent({
			...component,
			brand: { name: "Magic", slug: "magic" },
			library: { name: "Magic UI", slug: "magic-ui", logo: "https://x/l.png" },
		});
		expect(listed.entry.brand).toBeNull();
		expect(listed.library).toEqual({
			name: "Magic UI",
			slug: "magic-ui",
			logo: "https://x/l.png",
		});
	});

	it("shows no library line for a component whose library is gone", () => {
		expect(toListedComponent(component).library).toBeNull();
		expect(
			toListedComponent({ ...component, library: { name: "Magic UI" } }).library
		).toBeNull();
	});
});

describe("the category sponsors of a kind", () => {
	const sponsor: ApiEntry = {
		_id: "s1",
		kind: "tool",
		slug: "vector",
		name: "Vector",
		tagline: "Search for agents",
		pricing: "free",
	};

	it("are shown, marked as sponsored, on the plain list of the kind", () => {
		const shown = categorySponsorsOf({ items: [], sponsored: [sponsor] }, {});
		expect(shown.map((entry) => [entry._id, entry.sponsored])).toEqual([
			["s1", true],
		]);
	});

	it("are not shown over a search or a category", () => {
		const list = { items: [], sponsored: [sponsor] };
		expect(categorySponsorsOf(list, { q: "vector" })).toEqual([]);
		expect(categorySponsorsOf(list, { category: "voice" })).toEqual([]);
		expect(categorySponsorsOf({ items: [] }, {})).toEqual([]);
	});
});
