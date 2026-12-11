import { describe, expect, it } from "bun:test";
import { FakeEntryModel } from "../testing/fake-entry-model.ts";
import type { EnrichedComponent } from "./discover.ts";
import {
	inheritedLogo,
	type LibraryRow,
	syncLibraryComponents,
} from "./sync.ts";

const NOW = new Date("2026-11-29T01:00:00Z");
const LOGO = "https://ui.example.com/logo.png";
const OWN = "https://cdn.example.com/own-logo.png";

const library: LibraryRow = {
	_id: "lib1",
	homepageUrl: "https://ui.example.com",
	name: "Example UI",
	slug: "example-ui",
	status: "published",
	repoUrl: "https://github.com/acme/example-ui",
};

const components: EnrichedComponent[] = [
	{
		block: false,
		description: "A beautiful button. Many variants.",
		docsUrl: "https://ui.example.com/docs/components/button",
		name: "Button",
		slug: "button",
	},
	{
		block: true,
		image: "https://ui.example.com/og/hero.png",
		name: "Hero One",
		preview: { type: "image", url: "https://ui.example.com/og/hero.png" },
		slug: "hero-one",
	},
	{ block: false, name: "Sheet", slug: "sheet" },
];

function componentRows(model: FakeEntryModel) {
	return model.docs.filter((doc) => doc.kind === "component");
}

describe("component logo from its library", () => {
	it("gives components without a logo the library's logo, never replacing their own", async () => {
		const withLogo: LibraryRow = { ...library, logo: LOGO };
		const Entry = new FakeEntryModel([
			{ ...withLogo, kind: "component-library" },
			// Owned by the sync, with a logo of its own.
			{
				_id: "own1",
				kind: "component",
				slug: "lib1-sheet",
				name: "Sheet",
				homepageUrl: "https://ui.example.com",
				parentLibraryId: "lib1",
				componentSlug: "sheet",
				logo: OWN,
				status: "draft",
				source: { kind: "component-library" },
			},
			// Written by hand, without a logo.
			{
				_id: "old1",
				kind: "component",
				slug: "example-button",
				name: "Example Button",
				homepageUrl: "https://ui.example.com/docs/components/button",
				parentLibraryId: "lib1",
				componentSlug: "button",
				status: "published",
				source: { kind: "manual" },
			},
		]);
		await syncLibraryComponents(
			Entry,
			withLogo,
			{ components, notes: [], source: "registry" },
			{ now: NOW }
		);
		const logoOf = (slug: string) =>
			componentRows(Entry).find((row) => row.componentSlug === slug)?.logo;
		expect(logoOf("hero-one")).toBe(LOGO);
		expect(logoOf("button")).toBe(LOGO);
		expect(logoOf("sheet")).toBe(OWN);
	});

	it("writes no logo when the library has none", async () => {
		const Entry = new FakeEntryModel([
			{ ...library, kind: "component-library" },
		]);
		await syncLibraryComponents(
			Entry,
			library,
			{ components, notes: [], source: "registry" },
			{ now: NOW }
		);
		expect(componentRows(Entry).every((row) => !("logo" in row))).toBe(true);
	});
});

describe("inheritedLogo", () => {
	it("takes the library's logo only for a component without one", () => {
		const parent = { logo: "https://a.example/logo.png" };
		expect(inheritedLogo(undefined, parent)).toEqual({
			logo: "https://a.example/logo.png",
		});
		expect(inheritedLogo({ logo: "" }, parent)).toEqual({
			logo: "https://a.example/logo.png",
		});
		expect(inheritedLogo({ logo: "https://b.example/x.png" }, parent)).toEqual(
			{}
		);
		expect(inheritedLogo({}, { logo: null })).toEqual({});
		expect(inheritedLogo({}, {})).toEqual({});
	});
});
