import { describe, expect, test } from "bun:test";
import { fakeDeps } from "../bulk/fake-store.ts";
import { countDirectoryGaps } from "./count-gaps.ts";

const GITHUB_CARD = "https://opengraph.githubassets.com/1/acme/tool";

describe("countDirectoryGaps", () => {
	test("counts what is missing among published entries and writes nothing", async () => {
		const fake = fakeDeps();
		const { Entry, News, RawSource } = fake;
		const library = { kind: "component-library", ogImage: "https://a.dev/x" };
		const full = Entry.seed({ ...library, slug: "full", status: "published" });
		const drafts = Entry.seed({
			...library,
			slug: "drafts",
			status: "published",
		});
		Entry.seed({ ...library, slug: "none", status: "published" });
		Entry.seed({ ...library, slug: "hidden", status: "draft" });
		const component = { kind: "component", parentLibraryId: full };
		Entry.seed({ ...component, slug: "bare", status: "published" });
		Entry.seed({
			...component,
			componentPreview: { type: "image", url: "https://a.dev/p.png" },
			slug: "photo",
			status: "published",
		});
		Entry.seed({
			...component,
			ogImage: "https://a.dev/og.png",
			slug: "og",
			status: "published",
		});
		Entry.seed({
			kind: "component",
			parentLibraryId: drafts,
			slug: "d",
			status: "draft",
		});
		const tool = { kind: "tool", brandId: "b1", status: "published" };
		Entry.seed({ ...tool, ogImage: GITHUB_CARD, slug: "card" });
		Entry.seed({ ...tool, slug: "bare-tool" });
		Entry.seed({ ...tool, ogImage: "https://a.dev/shot.png", slug: "shot" });
		Entry.seed({
			...tool,
			ogImage: GITHUB_CARD,
			slug: "draft-card",
			status: "draft",
		});
		News.seed({ sourceKey: "1" });
		News.seed({ brandId: "b1", sourceKey: "2" });
		RawSource.seed({ kind: "telegram", url: "https://acme.dev" });
		RawSource.seed({ kind: "feed", url: "https://acme.dev/news" });

		expect(await countDirectoryGaps(fake.deps.models)).toEqual({
			components: 3,
			componentsWithoutPicture: 1,
			coversToReplace: 2,
			emptyLibraries: 2,
			emptyLibrariesWithDrafts: 1,
			libraries: 3,
			storiesWithoutOutlet: 1,
			telegramLinks: 1,
			// The four libraries: none has a publisher.
			toolsWithoutMaker: 4,
			waiting: { extract: 0, news: 0, triage: 2 },
		});
		expect(Entry.updates).toEqual([]);
	});
});
