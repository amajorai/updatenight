import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	appWithViewer,
	signedInGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

const ME = "66a000000000000000000001";
const OTHER = "66a000000000000000000002";
const POST = "66db00000000000000000101";
const ARTICLE = "66db00000000000000000102";
const PRIVATE = "66db00000000000000000103";
const REPORTED = "66db00000000000000000104";
const STORY = "66db00000000000000000201";
const DRAFT = "66db00000000000000000202";

interface Row {
	_id: string;
	itemId: string;
	itemType: string;
	userId: string;
}
type Filter = Record<string, unknown>;

let rows: Row[] = [];
let viewer: Viewer = null;
let clash = false;

const WRITTEN = new Date("2026-12-01T08:00:00.000Z");

const POSTS = [
	{ _id: POST, authorId: OTHER, body: "Shipped it", type: "update" },
	{
		_id: ARTICLE,
		article: { title: "How we ship" },
		authorId: OTHER,
		body: "Long text",
		type: "update",
	},
	{
		_id: PRIVATE,
		authorId: OTHER,
		body: "For me only",
		ownerPublic: false,
		type: "update",
	},
	{ _id: REPORTED, authorId: OTHER, body: "Spam", type: "reply" },
].map((post) => ({ ...post, authorName: "Nell Tarn", createdAt: WRITTEN }));

const STORIES = [
	{ _id: STORY, status: "published", title: "A launch" },
	{ _id: DRAFT, status: "draft", title: "Not out yet" },
].map((story) => ({
	...story,
	postedAt: WRITTEN,
	sourceName: "Some Blog",
	summary: "What happened",
}));

const idsOf = (filter: Filter) => (filter._id as { $in: string[] }).$in;

/** The stored saves a filter picks, as the database would. */
function matching(filter: Filter): Row[] {
	const below = (filter._id as { $lt: string } | undefined)?.$lt;
	const wanted = filter.$or as Pick<Row, "itemId" | "itemType">[] | undefined;
	return rows.filter(
		(row) =>
			row.userId === filter.userId &&
			(below === undefined || row._id < below) &&
			(wanted === undefined ||
				wanted.some(
					(one) => one.itemId === row.itemId && one.itemType === row.itemType
				))
	);
}

const updateOne = mock((save: Omit<Row, "_id">, ..._rest: unknown[]) => {
	if (clash) {
		return Promise.reject(Object.assign(new Error("twice"), { code: 11_000 }));
	}
	rows.push({ ...save, _id: `save-${rows.length}` });
	return Promise.resolve({});
});
const deleteOne = mock((_save: Omit<Row, "_id">) => Promise.resolve({}));

const SavedItem = {
	countDocuments: async (filter: Filter) => matching(filter).length,
	deleteOne,
	find: (filter: Filter) => ({
		select: () => ({ lean: async () => matching(filter) }),
		sort: () => ({
			limit: (count: number) => ({
				lean: async () =>
					matching(filter)
						.sort((a, b) => b._id.localeCompare(a._id))
						.slice(0, count),
			}),
		}),
	}),
	updateOne,
};

const listed = (list: unknown[]) => ({
	select: () => ({ lean: async () => list }),
});

mock.module("@updatenight/db", () => ({
	CommunityPost: {
		find: (filter: Filter) =>
			listed(POSTS.filter((post) => idsOf(filter).includes(post._id))),
	},
	News: {
		find: (filter: Filter) =>
			listed(
				STORIES.filter(
					(story) =>
						idsOf(filter).includes(story._id) && story.status === filter.status
				)
			),
	},
	Report: { distinct: async () => [REPORTED] },
	SavedItem,
}));
mock.module("../middleware/guards.ts", () => signedInGuards(() => viewer));

const { library } = await import("./library.ts");
const { MAX_SAVED_ITEMS_CHECK, parseSavedItemKeys } = await import(
	"../lib/saved-items.ts"
);

const app = appWithViewer("/api/library", library, () => viewer);

function send(method: string, path: string) {
	return app.request(`/api/library/items${path}`, { method });
}

function saved(itemType: string, itemId: string, userId = ME) {
	// Ids that sort like the ones of the database: a later save is greater.
	const _id = (rows.length + 1).toString(16).padStart(24, "0");
	rows.push({ _id, itemId, itemType, userId });
}

beforeEach(() => {
	viewer = { email: "builder@example.com", id: ME };
	rows = [];
	clash = false;
	updateOne.mockClear();
	deleteOne.mockClear();
});

describe("saving a post or a story", () => {
	it("keeps it once for the person, also when it is sent twice", async () => {
		const answer = await send("PUT", `/post/${POST}`);

		expect(answer.status).toBe(200);
		expect(await answer.json()).toEqual({ saved: true });
		const save = { itemId: POST, itemType: "post", userId: ME };
		expect(updateOne.mock.calls[0]).toEqual([
			save,
			{ $setOnInsert: save },
			{ upsert: true },
		]);

		clash = true;
		expect((await send("PUT", `/news/${STORY}`)).status).toBe(200);
	});

	it("refuses what the person cannot read, and what is no post or story", async () => {
		for (const path of [
			`/post/${PRIVATE}`,
			`/post/${REPORTED}`,
			`/post/${STORY}`,
			`/news/${DRAFT}`,
			`/entry/${POST}`,
			"/post/nope",
		]) {
			expect((await send("PUT", path)).status).toBe(404);
		}
		expect(updateOne).not.toHaveBeenCalled();
	});

	it("takes a save back, also of an item that is gone", async () => {
		const answer = await send("DELETE", `/news/${DRAFT}`);

		expect(await answer.json()).toEqual({ saved: false });
		expect(deleteOne).toHaveBeenCalledWith({
			itemId: DRAFT,
			itemType: "news",
			userId: ME,
		});
	});

	it("needs a signed-in person", async () => {
		viewer = null;

		for (const [method, path] of [
			["GET", ""],
			["GET", `/check?ids=post:${POST}`],
			["PUT", `/post/${POST}`],
			["DELETE", `/post/${POST}`],
		] as const) {
			expect((await send(method, path)).status).toBe(401);
		}
	});
});

describe("which rows on screen are saved", () => {
	it("answers only about the person's own saves", async () => {
		saved("post", POST);
		saved("news", STORY, OTHER);

		const answer = await send("GET", `/check?ids=post:${POST},news:${STORY}`);

		expect(await answer.json()).toEqual({ saved: [`post:${POST}`] });
	});

	it("leaves wrong keys out, and takes each item once", () => {
		expect(
			parseSavedItemKeys(
				`post:${POST},post:${POST.toUpperCase()},entry:${POST},news:x,${STORY}`
			)
		).toEqual([{ id: POST, type: "post" }]);
		const many = Array.from(
			{ length: MAX_SAVED_ITEMS_CHECK + 5 },
			(_, index) => `post:${index.toString(16).padStart(24, "0")}`
		);
		expect(parseSavedItemKeys(many.join(","))).toHaveLength(
			MAX_SAVED_ITEMS_CHECK
		);
	});
});

describe("the saved posts and stories in the Library", () => {
	it("lists the last saved first, without the ones that are hidden now", async () => {
		saved("news", STORY);
		saved("post", PRIVATE);
		saved("post", ARTICLE);
		saved("post", REPORTED);
		saved("post", POST);

		const answer = await send("GET", "");

		expect(await answer.json()).toEqual({
			items: [
				{
					by: "Nell Tarn",
					id: POST,
					kind: "post",
					postedAt: WRITTEN.toISOString(),
					text: "Shipped it",
					title: null,
					type: "post",
				},
				{
					by: "Nell Tarn",
					id: ARTICLE,
					kind: "article",
					postedAt: WRITTEN.toISOString(),
					text: "Long text",
					title: "How we ship",
					type: "post",
				},
				{
					by: "Some Blog",
					id: STORY,
					postedAt: WRITTEN.toISOString(),
					text: "What happened",
					title: "A launch",
					type: "news",
				},
			],
			nextBefore: null,
			total: 3,
		});
	});

	it("goes on where the part before ended, past hidden ones", async () => {
		saved("news", STORY);
		saved("post", PRIVATE);
		saved("post", REPORTED);
		saved("post", POST);

		const first = await (await send("GET", "?limit=1")).json();
		expect(first.items.map((item: { id: string }) => item.id)).toEqual([POST]);

		// More follow, so this is the number of saves.
		expect(first.total).toBe(4);

		const second = await (
			await send("GET", `?limit=1&before=${first.nextBefore}`)
		).json();
		expect(second.items.map((item: { id: string }) => item.id)).toEqual([
			STORY,
		]);
		expect(second.nextBefore).toBeNull();
		expect(second.total).toBeUndefined();
	});
});
