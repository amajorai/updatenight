import { describe, expect, it } from "bun:test";
import { FakeEntryModel } from "../testing/fake-entry-model.ts";
import type { EnrichedComponent } from "./discover.ts";
import {
	type LibraryRow,
	type SyncInput,
	syncLibraryComponents,
} from "./sync.ts";

// A page or a source that did not answer says nothing about a component.

const NOW = new Date("2026-11-29T01:00:00Z");
const LATER = new Date("2026-11-30T01:00:00Z");
const DOCS = "https://ui.example.com/docs/components";

const library: LibraryRow = {
	_id: "lib1",
	homepageUrl: "https://ui.example.com",
	name: "Example UI",
	slug: "example-ui",
	status: "published",
};
const button: EnrichedComponent = {
	block: false,
	description: "A button with loading and icon states.",
	docsUrl: `${DOCS}/button`,
	name: "Fancy Button",
	slug: "button",
};
const hero: EnrichedComponent = {
	block: true,
	name: "Hero One",
	preview: { type: "image", url: "https://ui.example.com/og/hero.png" },
	slug: "hero-one",
};

async function syncTwice(
	first: Partial<SyncInput>,
	second: Partial<SyncInput>
) {
	const Entry = new FakeEntryModel([{ ...library, kind: "component-library" }]);
	const base: SyncInput = {
		components: [button, hero],
		notes: [],
		source: "registry",
	};
	await syncLibraryComponents(
		Entry,
		library,
		{ ...base, ...first },
		{ now: NOW }
	);
	await syncLibraryComponents(
		Entry,
		library,
		{ ...base, ...second },
		{ now: LATER }
	);
	return (slug: string) => Entry.docs.find((doc) => doc.componentSlug === slug);
}

describe("a component page that did not answer", () => {
	const unread: EnrichedComponent = {
		block: false,
		docsUrl: button.docsUrl,
		name: "Button",
		pageUnread: true,
		slug: "button",
	};

	it("keeps the name, the texts and the published state", async () => {
		const row = await syncTwice(
			{ source: "sitemap" },
			{ components: [unread, hero], source: "sitemap" }
		);
		expect(row("button")).toMatchObject({
			componentChangedAt: NOW,
			description: button.description,
			name: "Fancy Button",
			status: "published",
		});
		expect(row("button")?.tagline).not.toBe("");
	});

	it("keeps the link and the preview of a registry component", async () => {
		const row = await syncTwice(
			{ components: [{ ...hero, docsUrl: `${DOCS}/hero-one` }] },
			{ components: [{ ...hero, preview: undefined }] }
		);
		expect(row("hero-one")).toMatchObject({
			componentPreview: hero.preview,
			homepageUrl: `${DOCS}/hero-one`,
			status: "published",
		});
	});

	it("does not hold up a page that is gone", async () => {
		const row = await syncTwice(
			{ source: "sitemap" },
			{ components: [{ ...unread, pageUnread: false }], source: "sitemap" }
		);
		expect(row("button")).toMatchObject({ description: "", status: "draft" });
	});
});

describe("a source that did not answer", () => {
	it("takes none of its components offline", async () => {
		const row = await syncTwice(
			{},
			{ components: [button], source: "sitemap", unread: ["registry"] }
		);
		expect(row("hero-one")?.status).toBe("published");
		expect(row("hero-one")?.componentSyncNote).toBeUndefined();
	});

	it("drafts nothing when the source used was read in part", async () => {
		const row = await syncTwice(
			{},
			{ components: [button], source: "sitemap", unread: ["sitemap"] }
		);
		expect(row("hero-one")?.status).toBe("published");
	});

	it("still drafts what a source that was read no longer has", async () => {
		const row = await syncTwice(
			{},
			{ components: [button], source: "sitemap", unread: [] }
		);
		expect(row("hero-one")?.status).toBe("draft");
	});
});
