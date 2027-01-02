import { beforeEach, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { LibraryPage } from "./types";

let address = "";

// The hooks of next/navigation only work inside a running Next app.
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/library",
	useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
	useSearchParams: () => new URLSearchParams(address),
}));

const { LibraryClient } = await import("./library-client");

const WORK = { _id: "66dd00000000000000000f01", name: "Work" };
const LATER = { _id: "66dd00000000000000000f02", name: "Later" };

const page = (title: string, folder: LibraryPage["folder"]): LibraryPage => ({
	_id: title,
	cover: null,
	createdAt: "2026-06-01T10:00:00.000Z",
	description: "",
	entry: null,
	favicon: null,
	folder,
	note: "",
	siteName: null,
	tags: [],
	title,
	type: "article",
	url: "https://example.com/",
});

const PAGES = {
	items: [page("Filed page", WORK), page("Loose page", null)],
	nextBefore: null,
};

/** What Saved shows at this address, as text. */
function savedAt(query: string): string {
	address = query;
	return renderToStaticMarkup(
		<LibraryClient
			authenticated
			initialCollections={[WORK, LATER]}
			items={{ items: [], nextBefore: null, total: 0 }}
			pageCounts={{ byFolder: { [WORK._id]: 4 }, unfiled: 3 }}
			pages={PAGES}
			saves={[]}
		/>
	).replace(/<[^>]*>/g, "|");
}

const pill = (name: string, count: number) =>
	new RegExp(`\\|${name}\\|+${count}\\|`);

beforeEach(() => {
	address = "";
});

describe("the folders of Saved", () => {
	test("count the saved pages they hold", () => {
		const text = savedAt("");
		expect(text).toMatch(pill("All", 7));
		expect(text).toMatch(pill("Work", 4));
		expect(text).toMatch(pill("Later", 0));
		expect(text).toMatch(pill("Unsorted", 3));
		expect(text).toContain("Filed page");
		expect(text).toContain("Loose page");
	});

	test("show only their own saved pages", () => {
		const work = savedAt(`folder=${WORK._id}`);
		expect(work).toContain("Filed page");
		expect(work).not.toContain("Loose page");
		expect(work).toContain("No directory saves in this folder");

		const unsorted = savedAt("folder=unsorted");
		expect(unsorted).toContain("Loose page");
		expect(unsorted).not.toContain("Filed page");

		const later = savedAt(`folder=${LATER._id}`);
		expect(later).not.toContain("Filed page");
		expect(later).not.toContain("Loose page");
		expect(later).toContain("No saves in this folder");
	});
});
