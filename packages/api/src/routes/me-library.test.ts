import { beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	jsonInit,
	signedInGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

// The private library of pages saved from the browser extension:
// /me/library/* and /me/folders. The database is an in-memory stand-in; the
// guards sign in the viewer below (none: 401).

type Doc = Record<string, unknown>;

const ADA = "66dd0000000000000000aaaa";
const BEN = "66dd0000000000000000bbbb";
const ADA_FOLDER = "66dd00000000000000000f01";
const BEN_FOLDER = "66dd00000000000000000f02";
const ENTRY_ID = "66dd00000000000000000e01";
const DRAFT_ID = "66dd00000000000000000e02";

const items: Doc[] = [];
const collections: Doc[] = [];
const entries: Doc[] = [];

let viewer: Viewer = null;

const libraryItems = memoryModel(items, {
	canonicalUrl: null,
	cover: null,
	description: "",
	entryId: null,
	favicon: null,
	folderId: null,
	imageUrl: null,
	note: "",
	selection: null,
	siteName: null,
	tags: [],
});

mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("../middleware/guards.ts", () => signedInGuards(() => viewer));
mock.module("@updatenight/db", () => ({
	Collection: memoryModel(collections),
	connectMongo: () => Promise.resolve(),
	Entry: memoryModel(entries),
	LibraryItem: libraryItems,
}));

const { meLibrary } = await import("./me-library.ts");
const app = appWithViewer("/me", meLibrary, () => viewer);

const person = (id: string): Viewer => ({
	id,
	email: `${id}@example.test`,
	role: "user",
});

function pageSave(overrides: Doc = {}): Doc {
	return {
		url: "https://github.com/astral-sh/uv",
		canonicalUrl: null,
		title: "astral-sh/uv",
		description: "A fast Python package manager.",
		cover: "https://opengraph.githubassets.com/1/astral-sh/uv",
		favicon: "https://github.githubassets.com/favicons/favicon.png",
		siteName: "GitHub",
		type: "repo",
		tags: ["python"],
		note: "Try it for the CLI rewrite.",
		folderId: null,
		entryId: null,
		selection: null,
		imageUrl: null,
		source: "popup",
		...overrides,
	};
}

function save(body: unknown) {
	return app.request("/me/library/items", jsonInit("POST", body));
}

async function saved(body: Doc = pageSave()) {
	const response = await save(body);
	expect(response.status).toBe(201);
	return ((await response.json()) as { item: Doc }).item;
}

async function list(query = "") {
	const response = await app.request(`/me/library/items${query}`);
	expect(response.status).toBe(200);
	return (await response.json()) as { items: Doc[]; nextBefore: string | null };
}

beforeEach(() => {
	viewer = person(ADA);
	items.splice(0);
	collections.splice(
		0,
		collections.length,
		{ _id: ADA_FOLDER, userId: ADA, name: "Later", createdAt: new Date(1) },
		{ _id: BEN_FOLDER, userId: BEN, name: "Ben's", createdAt: new Date(2) }
	);
	entries.splice(
		0,
		entries.length,
		{
			_id: ENTRY_ID,
			kind: "tool",
			status: "published",
			slug: "uv",
			name: "uv",
			logo: "https://cdn.example.test/uv.png",
		},
		{ _id: DRAFT_ID, kind: "tool", status: "draft", slug: "x", name: "X" }
	);
});

describe("signed out", () => {
	it("answers 401 on every route and keeps nothing", async () => {
		viewer = null;
		const id = "66dd00000000000000000001";
		const responses = await Promise.all([
			app.request("/me/library/items"),
			app.request("/me/library/lookup?url=https://example.com"),
			save(pageSave()),
			app.request(`/me/library/items/${id}`, { method: "DELETE" }),
			app.request("/me/folders"),
		]);
		expect(responses.map((response) => response.status)).toEqual([
			401, 401, 401, 401, 401,
		]);
		expect(items).toHaveLength(0);
	});
});

describe("POST /me/library/items", () => {
	it("saves a page as a private item of the viewer", async () => {
		const item = await saved();
		expect(item).toMatchObject({
			url: "https://github.com/astral-sh/uv",
			title: "astral-sh/uv",
			type: "repo",
			tags: ["python"],
			note: "Try it for the CLI rewrite.",
			private: true,
			source: "popup",
			folder: null,
			entry: null,
		});
		expect(typeof item._id).toBe("string");
		expect(items[0]).toMatchObject({
			userId: ADA,
			urlKey: "github.com/astral-sh/uv",
		});
	});

	it("answers the existing item with 200 for the same page in another form", async () => {
		const first = await saved();
		const response = await save(
			pageSave({ url: "http://www.github.com/astral-sh/uv/#readme" })
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as { item: Doc; created: boolean };
		expect(body.created).toBe(false);
		expect(body.item._id).toBe(first._id);
		expect(items).toHaveLength(1);
	});

	it("adds a new note, tag and selection to the page that is saved already", async () => {
		const first = await saved();
		const response = await save(
			pageSave({
				note: "Faster than pip.",
				selection: "Faster than pip.",
				source: "context-selection",
				tags: ["packaging"],
				title: "Another title",
			})
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as Doc & { item: Doc };
		expect(body).toMatchObject({ added: true, created: false, notAdded: [] });
		expect(body.item).toMatchObject({
			_id: first._id,
			note: "Try it for the CLI rewrite.\n\nFaster than pip.",
			selection: "Faster than pip.",
			tags: ["python", "packaging"],
			title: "astral-sh/uv",
		});
		// The same save once more has nothing to add.
		const again = (await (await save(pageSave())).json()) as Doc;
		expect(again).toMatchObject({ added: false, notAdded: [] });
		expect(items).toHaveLength(1);
	});

	it("keeps both notes when the save changes between the read and the write", async () => {
		await saved();
		const update = libraryItems.findOneAndUpdate;
		libraryItems.findOneAndUpdate = (...args) => {
			libraryItems.findOneAndUpdate = update;
			Object.assign(items[0] as Doc, {
				note: "From another tab.",
				updatedAt: new Date(Date.now() + 1000),
			});
			return update(...args);
		};
		const response = await save(pageSave({ note: "From this tab." }));
		expect(response.status).toBe(200);
		expect(items[0]?.note).toBe("From another tab.\n\nFrom this tab.");
	});

	it("says what the saved page has no room for", async () => {
		const picture = "https://cdn.example.test/one.png";
		await saved(pageSave({ imageUrl: picture }));
		const response = await save(
			pageSave({ imageUrl: "https://cdn.example.test/two.png" })
		);
		expect(await response.json()).toMatchObject({
			added: false,
			created: false,
			notAdded: ["image"],
		});
		expect(items[0]?.imageUrl).toBe(picture);
	});

	it("finds an earlier save by its canonical address", async () => {
		const first = await saved(
			pageSave({
				url: "https://example.com/post?utm_source=x",
				canonicalUrl: "https://example.com/post",
			})
		);
		const response = await save(pageSave({ url: "https://example.com/post" }));
		expect(response.status).toBe(200);
		expect(((await response.json()) as { item: Doc }).item._id).toBe(first._id);
	});

	it("answers the save that won when its canonical address is this page", async () => {
		const create = libraryItems.create;
		libraryItems.create = async (doc: Doc) => {
			libraryItems.create = create;
			await create({ ...doc, urlKey: "example.com/post", canonicalKey: null });
			throw Object.assign(new Error("E11000 duplicate key error"), {
				code: 11_000,
			});
		};
		const response = await save(
			pageSave({
				url: "https://example.com/post?utm_source=x",
				canonicalUrl: "https://example.com/post",
			})
		);
		expect(response.status).toBe(200);
		expect(items).toHaveLength(1);
		expect(items[0]?.pageKeys).toEqual([
			"example.com/post?utm_source=x",
			"example.com/post",
		]);
	});

	it("keeps the same page apart for two people", async () => {
		await saved();
		viewer = person(BEN);
		await saved();
		expect(items.map((row) => row.userId)).toEqual([ADA, BEN]);
	});

	it("refuses addresses that are not http or https", async () => {
		for (const url of [
			"javascript:alert(1)",
			"data:text/html,hi",
			"chrome://settings",
			"not a url",
		]) {
			const response = await save(pageSave({ url }));
			expect(response.status).toBe(400);
			expect(((await response.json()) as { error: string }).error).toContain(
				"url"
			);
		}
		expect(items).toHaveLength(0);
	});

	it("refuses a missing title, an unknown type or source and missing fields", async () => {
		const bad = [
			pageSave({ title: "   " }),
			pageSave({ type: "podcast" }),
			pageSave({ source: "api" }),
			pageSave({ tags: undefined }),
			pageSave({ note: "x".repeat(10_001) }),
			pageSave({ folderId: "not-an-id" }),
		];
		for (const body of bad) {
			expect((await save(body)).status).toBe(400);
		}
		expect(items).toHaveLength(0);
	});

	it("drops images and icons that are not web addresses instead of failing", async () => {
		const item = await saved(
			pageSave({
				cover: "javascript:alert(1)",
				favicon: "data:image/png;base64,AAAA",
				imageUrl: "chrome://favicon/x",
			})
		);
		expect(item).toMatchObject({ cover: null, favicon: null, imageUrl: null });
	});

	it("puts the save in the viewer's own folder and ignores someone else's", async () => {
		const mine = await saved(pageSave({ folderId: ADA_FOLDER }));
		expect(mine.folder).toEqual({ _id: ADA_FOLDER, name: "Later" });
		const theirs = await saved(
			pageSave({ url: "https://example.com/b", folderId: BEN_FOLDER })
		);
		expect(theirs).toMatchObject({ folderId: null, folder: null });
	});

	it("links a published directory entry and hides one that is not published", async () => {
		const linked = await saved(pageSave({ entryId: ENTRY_ID }));
		expect(linked.entry).toEqual({
			_id: ENTRY_ID,
			kind: "tool",
			slug: "uv",
			name: "uv",
			logo: "https://cdn.example.test/uv.png",
		});
		const draft = await saved(
			pageSave({ url: "https://example.com/d", entryId: DRAFT_ID })
		);
		expect(draft).toMatchObject({ entryId: null, entry: null });
	});
});

describe("GET /me/library/lookup", () => {
	it("finds the viewer's save ignoring www., a trailing slash and the hash", async () => {
		const item = await saved();
		const response = await app.request(
			`/me/library/lookup?url=${encodeURIComponent("https://www.github.com/astral-sh/uv/#x")}`
		);
		expect(response.status).toBe(200);
		expect(((await response.json()) as { item: Doc }).item._id).toBe(item._id);
	});

	it("answers null for a page another person saved", async () => {
		await saved();
		viewer = person(BEN);
		const response = await app.request(
			`/me/library/lookup?url=${encodeURIComponent("https://github.com/astral-sh/uv")}`
		);
		expect(await response.json()).toEqual({ item: null });
	});

	it("answers 400 without a web address", async () => {
		const response = await app.request("/me/library/lookup?url=ftp://x");
		expect(response.status).toBe(400);
	});
});

describe("GET /me/library/items", () => {
	it("lists only the viewer's saves, newest first", async () => {
		await saved(pageSave({ url: "https://a.example/" }));
		await saved(pageSave({ url: "https://b.example/" }));
		viewer = person(BEN);
		await saved(pageSave({ url: "https://ben.example/" }));
		viewer = person(ADA);
		const { items: mine } = await list();
		expect(mine.map((item) => item.url)).toEqual([
			"https://b.example/",
			"https://a.example/",
		]);
	});

	it("searches title, address, note and tags, and filters by type", async () => {
		await saved(pageSave({ url: "https://a.example/", title: "Rust book" }));
		await saved(
			pageSave({
				url: "https://b.example/",
				title: "Other",
				note: "read the (rust) part",
				type: "article",
			})
		);
		await saved(
			pageSave({ url: "https://c.example/", title: "Video", type: "video" })
		);
		expect((await list("?q=rust")).items).toHaveLength(2);
		expect((await list("?q=(rust)")).items).toHaveLength(1);
		expect((await list("?q=c.example")).items).toHaveLength(1);
		expect((await list("?type=video")).items.map((i) => i.title)).toEqual([
			"Video",
		]);
		expect((await list("?q=python")).items).toHaveLength(3);
	});

	it("pages with nextBefore", async () => {
		for (const name of ["a", "b", "c"]) {
			await saved(pageSave({ url: `https://${name}.example/` }));
		}
		const first = await list("?limit=2");
		expect(first.items).toHaveLength(2);
		expect(first.nextBefore).toBe(first.items[1]?._id as string);
		const second = await list(`?limit=2&before=${first.nextBefore}`);
		expect(second.items.map((item) => item.url)).toEqual([
			"https://a.example/",
		]);
		expect(second.nextBefore).toBeNull();
	});

	it("answers 400 for a bad filter", async () => {
		expect((await app.request("/me/library/items?type=podcast")).status).toBe(
			400
		);
		expect((await app.request("/me/library/items?limit=500")).status).toBe(400);
	});
});

describe("DELETE /me/library/items/:id", () => {
	it("deletes the viewer's own save", async () => {
		const item = await saved();
		const response = await app.request(`/me/library/items/${item._id}`, {
			method: "DELETE",
		});
		expect(response.status).toBe(200);
		expect(items).toHaveLength(0);
	});

	it("answers 404 for someone else's save and keeps it", async () => {
		const item = await saved();
		viewer = person(BEN);
		const response = await app.request(`/me/library/items/${item._id}`, {
			method: "DELETE",
		});
		expect(response.status).toBe(404);
		expect(items).toHaveLength(1);
	});

	it("answers 404 for an id that is not an id", async () => {
		const response = await app.request("/me/library/items/abc", {
			method: "DELETE",
		});
		expect(response.status).toBe(404);
	});
});

describe("GET /me/folders", () => {
	it("lists only the viewer's folders with their page counts", async () => {
		await saved(pageSave({ folderId: ADA_FOLDER }));
		await saved(pageSave({ url: "https://b.example/" }));
		const response = await app.request("/me/folders");
		expect(await response.json()).toEqual({
			folders: [{ _id: ADA_FOLDER, name: "Later", itemCount: 1 }],
			unfiledCount: 1,
		});
	});

	it("counts and lists the pages of a deleted folder as in no folder", async () => {
		await saved(pageSave({ folderId: ADA_FOLDER, title: "Filed" }));
		await saved(pageSave({ title: "Loose", url: "https://b.example/" }));
		await saved(pageSave({ title: "Left", url: "https://c.example/" }));
		Object.assign(items.find(({ title }) => title === "Left") ?? {}, {
			folderId: "66dd00000000000000000f03",
		});
		const titles = async (folderId: string) =>
			(await list(`?folderId=${folderId}`)).items.map(({ title }) => title);

		const response = await app.request("/me/folders");
		expect(await response.json()).toMatchObject({ unfiledCount: 2 });
		expect((await titles("none")).toSorted()).toEqual(["Left", "Loose"]);
		expect(await titles(ADA_FOLDER)).toEqual(["Filed"]);
	});
});
