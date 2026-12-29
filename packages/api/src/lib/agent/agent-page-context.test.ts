import { beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";

// What the chat is told of a page, against stand-ins of the collections:
// the reader's rights decide, never the address they sent.

const id = (n: number) => n.toString(16).padStart(24, "a");
const READER = { id: "reader", role: "user" };
const OTHER = { id: "other", role: "user" };
const ADMIN = { id: "boss", role: "admin" };

const models = {
	Brand: memoryModel([]),
	BuildEvent: memoryModel([]),
	BuilderProfile: memoryModel([]),
	CommunityPost: memoryModel([]),
	Entry: memoryModel([]),
	News: memoryModel([]),
	Report: memoryModel([]),
	ShowcaseProject: memoryModel([]),
};
mock.module("@updatenight/db", () => ({
	...models,
	connectMongo: () => Promise.resolve(),
}));

const { loadPageContext, MAX_PAGE_JSON, trimPage } = await import(
	"./agent-page-context.ts"
);

const listed = { ownerPublic: true, status: "published" };
const post = (n: number, extra: Record<string, unknown> = {}) => ({
	_id: id(n),
	authorHandle: "ana",
	authorId: "ana-id",
	authorName: "Ana",
	body: `Post ${n}`,
	createdAt: new Date(2026, 0, n),
	deletedAt: null,
	type: "post",
	...listed,
	...extra,
});
const read = async (reader: typeof READER, path: string) =>
	(await loadPageContext(reader, path))?.content ?? null;

beforeEach(() => {
	for (const model of Object.values(models)) {
		model.rows.length = 0;
	}
});

describe("the page the chat reads", () => {
	it("reads a published entry with its replies, and no draft", async () => {
		models.Entry.rows.push(
			{
				_id: id(1),
				description: "A fast runtime.",
				kind: "tool",
				name: "Bun",
				slug: "bun",
				status: "published",
			},
			{
				_id: id(2),
				kind: "tool",
				name: "Secret",
				slug: "secret",
				status: "draft",
			}
		);
		const under = { itemId: id(1), itemType: "entry" };
		models.CommunityPost.rows.push(
			post(3, { body: "Love it", target: under, type: "reply" }),
			post(4, {
				body: "From a private profile",
				ownerPublic: false,
				target: under,
				type: "reply",
			}),
			post(5, {
				body: "Hidden",
				status: "hidden",
				target: under,
				type: "reply",
			}),
			post(6, {
				body: "Deleted",
				deletedAt: new Date(),
				target: under,
				type: "reply",
			}),
			post(7, { body: "Reported by me", target: under, type: "reply" })
		);
		models.Report.rows.push({
			_id: id(8),
			reporterId: "reader",
			targetId: id(7),
			targetType: "post",
		});

		expect(await loadPageContext(READER, "/tools/bun")).toMatchObject({
			content: {
				description: "A fast runtime.",
				name: "Bun",
				replies: [{ author: "Ana (@ana)", text: "Love it" }],
			},
			page: "entry",
			path: "/tools/bun",
		});
		expect(await loadPageContext(READER, "/tools/secret")).toEqual({
			content: null,
			page: "entry",
			path: "/tools/secret",
		});
	});

	it("keeps an unpublished story and an unlisted event to itself", async () => {
		models.News.rows.push(
			{ _id: id(1), status: "published", title: "Out" },
			{ _id: id(2), status: "draft", title: "Not out" }
		);
		models.BuildEvent.rows.push(
			{ _id: id(3), title: "Open", ...listed },
			{ _id: id(4), title: "Closed", ownerPublic: false, status: "published" }
		);
		expect(await read(READER, `/news/${id(1)}`)).toMatchObject({
			title: "Out",
		});
		expect(await read(READER, `/news/${id(2)}`)).toBeNull();
		expect(await read(READER, `/events/${id(3)}`)).toMatchObject({
			title: "Open",
		});
		expect(await read(READER, `/events/${id(4)}`)).toBeNull();
	});

	it("shows a private member's post, project and profile to them alone", async () => {
		const mine = { ownerPublic: false, status: "published" };
		models.CommunityPost.rows.push(post(1, { authorId: "reader", ...mine }));
		models.ShowcaseProject.rows.push({
			_id: id(2),
			ownerId: "reader",
			title: "Mine",
			...mine,
		});
		models.BuilderProfile.rows.push({
			displayName: "Reader",
			handle: "reader",
			isPublic: false,
			userId: "reader",
		});
		for (const path of [
			`/posts/${id(1)}`,
			`/projects/${id(2)}`,
			"/people/reader",
		]) {
			expect(await read(READER, path)).not.toBeNull();
			expect(await read(OTHER, path)).toBeNull();
			// Staff read members' pages like everyone else.
			expect(await read(ADMIN, path)).toBeNull();
		}
	});

	it("gives nothing of a deleted or hidden post, even to its author", async () => {
		models.CommunityPost.rows.push(
			post(1, { authorId: "reader", deletedAt: new Date() }),
			post(2, { authorId: "reader", status: "hidden" })
		);
		expect(await read(READER, `/posts/${id(1)}`)).toBeNull();
		expect(await read(READER, `/posts/${id(2)}`)).toBeNull();
	});

	it("names an admin section to staff only, with none of its data", async () => {
		expect(await loadPageContext(READER, "/admin/users")).toBeNull();
		expect(
			await loadPageContext({ id: "reader", role: null }, "/admin")
		).toBeNull();
		expect(await loadPageContext(ADMIN, "/admin/users")).toEqual({
			content: { section: "users" },
			page: "admin",
			path: "/admin/users",
		});
	});

	it("lists only published entries and listed posts", async () => {
		models.Entry.rows.push(
			{
				_id: id(1),
				kind: "mcp",
				name: "Live",
				slug: "live",
				status: "published",
			},
			{ _id: id(2), kind: "mcp", name: "Draft", slug: "draft", status: "draft" }
		);
		expect(await read(READER, "/directory?type=mcp")).toMatchObject({
			filters: { kind: "mcp" },
			items: [{ name: "Live", path: "/mcp/live" }],
		});
		models.CommunityPost.rows.push(
			post(3),
			post(4, { ownerPublic: false }),
			post(5, { type: "reply" })
		);
		const feed = await read(READER, "/");
		expect(
			(feed?.items as { path: string }[]).map((item) => item.path)
		).toEqual([`/posts/${id(3)}`]);
	});

	it("reads the same page of the news as the member sees", async () => {
		for (let n = 1; n <= 60; n++) {
			models.News.rows.push({
				_id: id(n),
				postedAt: new Date(2026, 0, 1, 0, 60 - n),
				source: { kind: n === 60 ? "feed" : "manual" },
				status: "published",
				title: `Story ${n}`,
			});
		}
		const titles = async (path: string) =>
			((await read(READER, path))?.items as { title: string }[]).map(
				(item) => item.title
			);
		expect((await titles("/news"))[0]).toBe("Story 1");
		expect(await titles("/news?page=2")).toHaveLength(7);
		expect((await titles("/news?page=2"))[0]).toBe("Story 54");
		expect(await titles("/news?page=2&origin=curated")).not.toContain(
			"Story 60"
		);
	});

	it("reads single components where the page lists them", async () => {
		const component = (n: number, status = "published") => ({
			_id: id(n),
			componentLibrarySlug: "kit",
			componentSlug: `part-${n}`,
			kind: "component",
			name: `Part ${n}`,
			publishedAt: new Date(2026, 0, n),
			slug: `kit-part-${n}`,
			status,
		});
		const bun = { _id: id(4), kind: "tool", slug: "bun", status: "published" };
		models.Entry.rows.push(
			component(1),
			component(2),
			component(3, "draft"),
			bun
		);
		expect(
			await read(READER, "/directory?type=components&view=all&sort=newest")
		).toMatchObject({
			filters: { kind: "component", sort: "newest" },
			items: [
				{ name: "Part 2", path: "/libraries/kit/part-2" },
				{ name: "Part 1", path: "/libraries/kit/part-1" },
			],
		});
	});

	it("reads nothing of a page without a record", async () => {
		expect(await loadPageContext(READER, "/account")).toEqual({
			content: null,
			page: "other",
			path: "/account",
		});
	});
});

describe("the size of a page", () => {
	it("cuts lists from the end first, then text", () => {
		const items = Array.from({ length: 200 }, (_, n) => ({
			name: `Item ${n}`,
			tagline: "x".repeat(100),
		}));
		const page = trimPage({ items, title: "List" });
		expect(JSON.stringify(page).length).toBeLessThanOrEqual(MAX_PAGE_JSON);
		expect((page.items as unknown[])[0]).toEqual(items[0]);
		expect(page.title).toBe("List");
		// The page it was cut from stays whole.
		expect(items).toHaveLength(200);

		const long = trimPage({ body: "y".repeat(9000), title: "Long" });
		expect(long).toEqual({ body: "y".repeat(300), title: "Long" });
	});
});
