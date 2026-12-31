import { describe, expect, it } from "bun:test";
import { FakeEntryModel } from "../testing/fake-entry-model.ts";
import type { EnrichedComponent } from "./discover.ts";
import {
	type LibraryRow,
	linkLegacyComponents,
	matchLegacyComponent,
	syncLibraryComponents,
} from "./sync.ts";

const NOW = new Date("2026-11-29T01:00:00Z");
const LATER = new Date("2026-11-30T01:00:00Z");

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
		installSnippet:
			"npx shadcn@latest add https://ui.example.com/r/button.json",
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

describe("component upsert", () => {
	it("creates components once and updates them on a second sync", async () => {
		const Entry = new FakeEntryModel([
			{ ...library, kind: "component-library" },
		]);
		const input = { components, notes: [], source: "registry" as const };

		const first = await syncLibraryComponents(Entry, library, input, {
			now: NOW,
		});
		const second = await syncLibraryComponents(Entry, library, input, {
			now: LATER,
		});

		expect(first).toMatchObject({
			created: 3,
			updated: 0,
			published: 2,
			drafts: 1,
		});
		expect(second).toMatchObject({ created: 0, updated: 3, missing: 0 });
		const rows = componentRows(Entry);
		expect(rows).toHaveLength(3);
		const button = rows.find((row) => row.componentSlug === "button");
		expect(button).toMatchObject({
			slug: "lib1-button",
			status: "published",
			tagline: "A button.",
			parentLibraryId: "lib1",
			componentLibrarySlug: "example-ui",
			componentSource: "registry",
			installSnippet:
				"npx shadcn@latest add https://ui.example.com/r/button.json",
			tags: ["example-ui", "components"],
			publishedAt: NOW,
			componentSyncedAt: LATER,
		});
		expect(rows.find((row) => row.componentSlug === "hero-one")).toMatchObject({
			status: "published",
			tags: ["example-ui", "block"],
		});
		expect(rows.find((row) => row.componentSlug === "sheet")?.status).toBe(
			"draft"
		);
		expect(Entry.docs[0]).toMatchObject({
			componentSource: "registry",
			componentSyncNote: "",
		});
	});

	it("dates a component when it appears and when its text changes, not on every sync", async () => {
		const Entry = new FakeEntryModel([
			{ ...library, kind: "component-library" },
		]);
		const input = { components, notes: [], source: "registry" as const };
		const changedAt = (slug: string) =>
			componentRows(Entry).find((row) => row.componentSlug === slug)
				?.componentChangedAt;

		await syncLibraryComponents(Entry, library, input, { now: NOW });
		expect(changedAt("button")).toEqual(NOW);
		expect(changedAt("hero-one")).toEqual(NOW);

		// The same components again: nothing changed.
		await syncLibraryComponents(Entry, library, input, { now: LATER });
		expect(changedAt("button")).toEqual(NOW);
		expect(changedAt("hero-one")).toEqual(NOW);

		// New text for the button only.
		const MUCH_LATER = new Date("2026-12-02T01:00:00Z");
		const edited = components.map((component) => {
			if (component.slug === "button") {
				return {
					...component,
					description: "A button with loading and icon states.",
				};
			}
			return component;
		});
		await syncLibraryComponents(
			Entry,
			library,
			{ ...input, components: edited },
			{ now: MUCH_LATER }
		);
		expect(changedAt("button")).toEqual(MUCH_LATER);
		expect(changedAt("hero-one")).toEqual(NOW);

		// A sync that reads no description this time is no update.
		const unread = edited.map(
			({ description: _lost, ...component }) => component
		);
		await syncLibraryComponents(
			Entry,
			library,
			{ ...input, components: unread },
			{ now: new Date("2026-12-03T01:00:00Z") }
		);
		expect(changedAt("button")).toEqual(MUCH_LATER);
	});

	it("keeps a captured demo photo when the library is synced again", async () => {
		const Entry = new FakeEntryModel([
			{ ...library, kind: "component-library" },
		]);
		const input = { components, notes: [], source: "registry" as const };
		await syncLibraryComponents(Entry, library, input, { now: NOW });
		const captured = {
			type: "image",
			url: "https://assets.example.com/component-captures/hero-1a2b3c4d.webp",
			background: "#ffffff",
		};
		const hero = componentRows(Entry).find(
			(row) => row.componentSlug === "hero-one"
		);
		if (!hero) {
			throw new Error("hero-one was not created");
		}
		hero.componentPreview = captured;
		await syncLibraryComponents(Entry, library, input, { now: LATER });
		expect(
			componentRows(Entry).find((row) => row.componentSlug === "hero-one")
				?.componentPreview
		).toEqual(captured);
	});

	it("keeps components of a draft library as drafts", async () => {
		const draftLibrary = { ...library, status: "draft" };
		const Entry = new FakeEntryModel([
			{ ...draftLibrary, kind: "component-library" },
		]);
		await syncLibraryComponents(
			Entry,
			draftLibrary,
			{ components, notes: [], source: "sitemap" },
			{ now: NOW }
		);
		expect(componentRows(Entry).every((row) => row.status === "draft")).toBe(
			true
		);
	});

	it("sets a component that disappeared to draft with a note, never deletes it", async () => {
		const Entry = new FakeEntryModel([
			{ ...library, kind: "component-library" },
		]);
		await syncLibraryComponents(
			Entry,
			library,
			{ components, notes: [], source: "registry" },
			{ now: NOW }
		);
		const stats = await syncLibraryComponents(
			Entry,
			library,
			{ components: components.slice(1), notes: [], source: "registry" },
			{ now: LATER }
		);

		expect(stats.missing).toBe(1);
		const button = componentRows(Entry).find(
			(row) => row.componentSlug === "button"
		);
		expect(button?.status).toBe("draft");
		expect(button?.componentSyncNote).toBe(
			"Not found in the library's registry source on 2026-11-30"
		);
		expect(componentRows(Entry)).toHaveLength(3);

		// It comes back on the next sync and loses the note.
		await syncLibraryComponents(
			Entry,
			library,
			{ components, notes: [], source: "registry" },
			{ now: LATER }
		);
		const back = componentRows(Entry).find(
			(row) => row.componentSlug === "button"
		);
		expect(back?.status).toBe("published");
		expect(back?.componentSyncNote).toBeUndefined();
	});

	it("drafts nothing when a sync found nothing, and keeps an AI source", async () => {
		const aiLibrary: LibraryRow = { ...library, componentSource: "ai" };
		const Entry = new FakeEntryModel([
			{ ...aiLibrary, kind: "component-library" },
		]);
		await syncLibraryComponents(
			Entry,
			aiLibrary,
			{ components, notes: [], source: "ai" },
			{ now: NOW }
		);
		await syncLibraryComponents(
			Entry,
			aiLibrary,
			{
				components: [],
				notes: ["registry: HTTP 404 (6 URLs tried)"],
				source: "none",
			},
			{ now: LATER }
		);

		expect(
			componentRows(Entry).filter((row) => row.status === "published")
		).toHaveLength(2);
		expect(Entry.docs[0]).toMatchObject({
			componentSource: "ai",
			componentSyncNote: "registry: HTTP 404 (6 URLs tried)",
		});
	});

	it("leaves AI components alone on a sync without AI", async () => {
		const Entry = new FakeEntryModel([
			{ ...library, kind: "component-library" },
		]);
		await syncLibraryComponents(
			Entry,
			library,
			{ components: components.slice(0, 1), notes: [], source: "ai" },
			{ now: NOW }
		);
		await syncLibraryComponents(
			Entry,
			library,
			{ components: components.slice(1), notes: [], source: "registry" },
			{ now: LATER }
		);
		expect(
			componentRows(Entry).find((row) => row.componentSlug === "button")?.status
		).toBe("published");
	});

	it("merges into a hand-written entry without overwriting it or unpublishing it", async () => {
		const Entry = new FakeEntryModel([
			{ ...library, kind: "component-library" },
			{
				_id: "old1",
				kind: "component",
				slug: "example-button",
				name: "Example Button",
				description: "Hand-written description.",
				tagline: "Hand-written tagline.",
				homepageUrl: "https://ui.example.com/docs/components/button",
				parentLibraryId: "lib1",
				componentSlug: "button",
				status: "published",
				source: { kind: "manual" },
			},
		]);
		const stats = await syncLibraryComponents(
			Entry,
			library,
			{ components: components.slice(0, 1), notes: [], source: "registry" },
			{ now: NOW }
		);

		expect(stats).toMatchObject({ created: 0, merged: 1 });
		expect(componentRows(Entry)).toHaveLength(1);
		expect(componentRows(Entry)[0]).toMatchObject({
			name: "Example Button",
			description: "Hand-written description.",
			installSnippet:
				"npx shadcn@latest add https://ui.example.com/r/button.json",
			docsUrl: "https://ui.example.com/docs/components/button",
			status: "published",
		});
		// A later sync without it does not draft a hand-written entry.
		await syncLibraryComponents(
			Entry,
			library,
			{ components: components.slice(1), notes: [], source: "registry" },
			{ now: LATER }
		);
		expect(componentRows(Entry).find((row) => row._id === "old1")?.status).toBe(
			"published"
		);
	});
});

describe("linking component entries without a library", () => {
	const libraries: LibraryRow[] = [
		library,
		{
			_id: "lib2",
			homepageUrl: "https://ui.example.com/pro",
			name: "Example Pro",
			slug: "example-pro",
		},
		{
			_id: "lib3",
			homepageUrl: "https://github.com/someone/repo-ui",
			repoUrl: "https://github.com/someone/repo-ui",
			name: "Repo UI",
			slug: "repo-ui",
		},
		{
			_id: "lib4",
			homepageUrl: "https://github.com/other/thing",
			name: "Thing",
			slug: "thing",
		},
	];

	it("matches by site, longest homepage path first, and by repository", () => {
		expect(
			matchLegacyComponent(
				{
					_id: "c1",
					homepageUrl: "https://www.ui.example.com/docs/components/marquee",
					name: "Marquee",
				},
				libraries
			)
		).toMatchObject({ library: { slug: "example-ui" }, slug: "marquee" });
		expect(
			matchLegacyComponent(
				{
					_id: "c2",
					homepageUrl: "https://ui.example.com/pro/blocks/pricing-table",
					name: "Pricing",
				},
				libraries
			)
		).toMatchObject({
			library: { slug: "example-pro" },
			slug: "pricing-table",
		});
		expect(
			matchLegacyComponent(
				{
					_id: "c3",
					homepageUrl: "https://someone.dev/fancy-input",
					repoUrl: "https://github.com/someone/repo-ui",
					name: "Fancy Input",
				},
				libraries
			)
		).toMatchObject({ library: { slug: "repo-ui" }, slug: "fancy-input" });
	});

	it("never matches by a shared host alone", () => {
		expect(
			matchLegacyComponent(
				{
					_id: "c4",
					homepageUrl: "https://github.com/third/party",
					name: "Party",
				},
				libraries
			)
		).toBeUndefined();
	});

	it("links once and reports a slug that is already taken", async () => {
		const Entry = new FakeEntryModel([
			...libraries.map((item) => ({ ...item, kind: "component-library" })),
			{
				_id: "taken",
				kind: "component",
				slug: "lib1-marquee",
				name: "Marquee",
				homepageUrl: "https://ui.example.com/docs/components/marquee",
				parentLibraryId: "lib1",
				componentSlug: "marquee",
			},
			{
				_id: "c1",
				kind: "component",
				slug: "marquee-old",
				name: "Marquee",
				homepageUrl: "https://ui.example.com/docs/components/marquee",
			},
			{
				_id: "c2",
				kind: "component",
				slug: "dock",
				name: "Dock",
				homepageUrl: "https://ui.example.com/docs/components/dock",
			},
			{
				_id: "c3",
				kind: "component",
				slug: "lonely",
				name: "Lonely",
				homepageUrl: "https://lonely.example.org",
			},
		]);
		const result = await linkLegacyComponents(Entry);

		expect(result.total).toBe(3);
		expect(result.linked).toEqual([
			{ name: "Dock", library: "example-ui", slug: "dock" },
		]);
		expect(result.duplicates.map((item) => item.name)).toEqual(["Marquee"]);
		expect(result.ambiguousOrNoMatch.map((item) => item.name)).toEqual([
			"Lonely",
		]);
		expect(Entry.docs.find((doc) => doc._id === "c2")).toMatchObject({
			parentLibraryId: "lib1",
			componentLibrarySlug: "example-ui",
			componentSlug: "dock",
		});

		const again = await linkLegacyComponents(Entry);
		expect(again.linked).toEqual([]);
		expect(again.total).toBe(2);
	});
});
