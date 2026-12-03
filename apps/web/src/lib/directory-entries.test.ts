import { describe, expect, it } from "bun:test";
import {
	type ApiEntry,
	componentsQuery,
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

describe("the list of every component", () => {
	it("asks for single components in the mixed order", () => {
		expect(componentsQuery({ page: 3, q: "card" })).toBe(
			"/api/entries?kind=component&q=card&sort=mix&limit=48&page=3"
		);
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
