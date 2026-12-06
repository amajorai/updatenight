import { beforeEach, describe, expect, it } from "bun:test";
import {
	callAdmin,
	linkStoryOutlet,
	OUTLET_OF_HOST,
	resetMocks,
} from "./admin-mutations-route-check.harness.ts";
import { Brand, News } from "./admin-mutations-route-check.models.ts";
import {
	ID_BRAND_ONE,
	ID_BRAND_TWO,
	ID_NEWS_ONE,
	ID_NEWS_TWO,
	responseDocument,
	state,
	stringField,
	type TestDocument,
} from "./admin-mutations-route-check.store.ts";
import { withLoggedErrors } from "./logged-errors.ts";

// The outlet of a news story that an admin creates or edits, and what the
// stories of a publisher keep when an admin deletes it. The linker is a
// stand-in (the scraper tests cover what it finds and makes).

const NEWS_OUTLET = OUTLET_OF_HOST["news.example.test"];
const OTHER_OUTLET = OUTLET_OF_HOST["other.example.test"];
const SOURCE = "https://news.example.test/item";
const NO_OUTLET_SOURCE = "https://nowhere.example.test/item";

beforeEach(resetMocks);

function stored(id: string): TestDocument | undefined {
	return state.news.find((story) => story._id === id);
}

async function createStory(sourceUrl = SOURCE): Promise<string> {
	const created = await callAdmin("admin", "/news", "POST", {
		postedAt: "2026-12-06",
		sourceName: "Example News",
		sourceUrl,
		summary: "Created through the admin route.",
		title: "A story",
	});
	expect(created.status).toBe(201);
	return stringField(await responseDocument(created), "_id");
}

function edit(id: string, body: TestDocument): Promise<Response> {
	return callAdmin("admin", `/news/${id}`, "PATCH", body);
}

describe("the outlet of a story an admin saves", () => {
	it("links a created story to the outlet of its source address", async () => {
		const id = await createStory();

		expect(stored(id)?.brandId).toBe(NEWS_OUTLET);
		expect(linkStoryOutlet).toHaveBeenCalledTimes(1);
		expect(linkStoryOutlet.mock.calls[0]?.slice(0, 2)).toEqual([
			SOURCE,
			"Example News",
		]);
		expect(state.audit.at(-1)).toMatchObject({
			action: "news.create",
			targetId: id,
		});
	});

	it("saves the story when its address names no outlet", async () => {
		const id = await createStory(NO_OUTLET_SOURCE);

		expect(stored(id)).toMatchObject({ sourceUrl: NO_OUTLET_SOURCE });
		expect(stored(id)).not.toHaveProperty("brandId");
		expect(News.updateOne).not.toHaveBeenCalled();
	});

	it("saves the story when the outlet lookup fails, and logs the failure", async () => {
		linkStoryOutlet.mockImplementationOnce(() =>
			Promise.reject(new Error("lookup timed out"))
		);
		const { result: id, lines } = await withLoggedErrors(() => createStory());

		expect(stored(id)).toMatchObject({ title: "A story" });
		expect(stored(id)).not.toHaveProperty("brandId");
		expect(lines).toEqual([
			`[admin] outlet link of story ${id} failed: lookup timed out`,
		]);

		// The edit is saved as well when the lookup fails then.
		linkStoryOutlet.mockImplementationOnce(() =>
			Promise.reject(new Error("lookup timed out"))
		);
		const { result: edited } = await withLoggedErrors(() =>
			edit(id, { sourceUrl: "https://other.example.test/item" })
		);

		expect(edited.status).toBe(200);
		expect(stored(id)?.sourceUrl).toBe("https://other.example.test/item");
	});

	it("does not ask the linker for a story created with its outlet named", async () => {
		const created = await callAdmin("admin", "/news", "POST", {
			brandId: ID_BRAND_ONE,
			postedAt: "2026-12-06",
			sourceName: "Example News",
			sourceUrl: SOURCE,
			summary: "Created with its outlet named.",
			title: "A story",
		});

		expect(created.status).toBe(201);
		expect(linkStoryOutlet).not.toHaveBeenCalled();
		expect(state.news.at(-1)?.brandId).toBe(ID_BRAND_ONE);
	});

	it("links the story again when its source address changes", async () => {
		const id = await createStory();
		linkStoryOutlet.mockClear();

		const moved = await edit(id, {
			sourceUrl: "https://other.example.test/item",
		});

		expect(moved.status).toBe(200);
		expect(stored(id)?.brandId).toBe(OTHER_OUTLET);
		expect(linkStoryOutlet.mock.calls[0]?.slice(0, 2)).toEqual([
			"https://other.example.test/item",
			"Example News",
		]);
	});

	it("takes the outlet off when the new address names none", async () => {
		const id = await createStory();

		expect((await edit(id, { sourceUrl: NO_OUTLET_SOURCE })).status).toBe(200);
		expect(stored(id)?.sourceUrl).toBe(NO_OUTLET_SOURCE);
		expect(stored(id)).not.toHaveProperty("brandId");
	});

	it("leaves the outlet alone when the edit keeps or does not name the address", async () => {
		const id = await createStory();
		linkStoryOutlet.mockClear();
		News.updateOne.mockClear();

		for (const body of [
			{ status: "published", title: "A better title" },
			{ sourceUrl: SOURCE, summary: "The same address again." },
		]) {
			expect((await edit(id, body)).status).toBe(200);
		}
		expect(linkStoryOutlet).not.toHaveBeenCalled();
		expect(News.updateOne).not.toHaveBeenCalled();
		expect(stored(id)).toMatchObject({
			brandId: NEWS_OUTLET,
			title: "A better title",
		});
	});

	it("links a story that had no outlet when its address is saved again", async () => {
		const story = stored(ID_NEWS_ONE) as TestDocument;
		story.sourceUrl = SOURCE;
		story.sourceName = "Example News";

		expect((await edit(ID_NEWS_ONE, { sourceUrl: SOURCE })).status).toBe(200);
		expect(stored(ID_NEWS_ONE)?.brandId).toBe(NEWS_OUTLET);
	});

	it("keeps the outlet an edit names itself", async () => {
		const id = await createStory();
		linkStoryOutlet.mockClear();

		const edited = await edit(id, {
			brandId: ID_BRAND_TWO,
			sourceUrl: "https://other.example.test/item",
		});

		expect(edited.status).toBe(200);
		expect(linkStoryOutlet).not.toHaveBeenCalled();
		expect(stored(id)?.brandId).toBe(ID_BRAND_TWO);
	});

	it("answers 404 for an unknown story without asking the linker", async () => {
		const missing = await edit("0000000000000000000000ff", {
			sourceUrl: SOURCE,
		});

		expect(missing.status).toBe(404);
		expect(linkStoryOutlet).not.toHaveBeenCalled();
		expect(News.updateOne).not.toHaveBeenCalled();
	});

	it("refuses anyone but an admin before a story is written or an outlet looked up", async () => {
		const body = { sourceName: "Example News", sourceUrl: SOURCE, title: "No" };
		for (const [role, status] of [
			["editor", 403],
			[undefined, 401],
		] as const) {
			expect((await callAdmin(role, "/news", "POST", body)).status).toBe(
				status
			);
			expect(
				(await callAdmin(role, `/news/${ID_NEWS_ONE}`, "PATCH", body)).status
			).toBe(status);
			expect((await callAdmin(role, "/news", "GET")).status).toBe(status);
		}
		expect(linkStoryOutlet).not.toHaveBeenCalled();
		expect(News.create).not.toHaveBeenCalled();
		expect(News.findByIdAndUpdate).not.toHaveBeenCalled();
		expect(state.news).toHaveLength(2);
		expect(stored(ID_NEWS_ONE)?.title).toBe("First News Item");
	});
});

describe("the stories of a publisher an admin deletes", () => {
	beforeEach(() => {
		(stored(ID_NEWS_ONE) as TestDocument).brandId = ID_BRAND_ONE;
		(stored(ID_NEWS_TWO) as TestDocument).brandId = ID_BRAND_TWO;
	});

	it("lose their outlet in the bulk delete, and only they", async () => {
		const deleted = await callAdmin("admin", "/brands/bulk-delete", "POST", {
			ids: [ID_BRAND_TWO],
		});

		expect(deleted.status).toBe(200);
		expect(state.brands.some((brand) => brand._id === ID_BRAND_TWO)).toBe(
			false
		);
		// The next outlet sweep links a story without an outlet again.
		expect(stored(ID_NEWS_TWO)).not.toHaveProperty("brandId");
		expect(stored(ID_NEWS_ONE)?.brandId).toBe(ID_BRAND_ONE);
		expect(News.updateMany.mock.calls).toEqual([
			[{ brandId: { $in: [ID_BRAND_TWO] } }, { $unset: { brandId: 1 } }],
		]);
	});

	it("lose their outlet in the delete of one publisher, before it is deleted", async () => {
		const order: string[] = [];
		News.updateMany.mockImplementationOnce(() => {
			order.push("stories");
			return Promise.resolve({ modifiedCount: 0 });
		});
		Brand.findByIdAndDelete.mockImplementationOnce(() => {
			order.push("publisher");
			return Promise.resolve(null);
		});

		const deleted = await callAdmin(
			"admin",
			`/brands/${ID_BRAND_ONE}`,
			"DELETE"
		);

		expect(deleted.status).toBe(200);
		expect(order).toEqual(["stories", "publisher"]);
		expect(News.updateMany.mock.calls).toEqual([
			[{ brandId: { $in: [ID_BRAND_ONE] } }, { $unset: { brandId: 1 } }],
		]);
	});

	it("keep it when the delete is refused or names no publisher", async () => {
		const notAnId = await callAdmin(
			"admin",
			"/brands/not-an-object-id",
			"DELETE"
		);
		const editor = await callAdmin(
			"editor",
			`/brands/${ID_BRAND_ONE}`,
			"DELETE"
		);
		const editorBulk = await callAdmin(
			"editor",
			"/brands/bulk-delete",
			"POST",
			{
				ids: [ID_BRAND_ONE, ID_BRAND_TWO],
			}
		);

		expect([notAnId.status, editor.status, editorBulk.status]).toEqual([
			404, 403, 403,
		]);
		expect(News.updateMany).not.toHaveBeenCalled();
		expect(stored(ID_NEWS_ONE)?.brandId).toBe(ID_BRAND_ONE);
		expect(stored(ID_NEWS_TWO)?.brandId).toBe(ID_BRAND_TWO);
		expect(state.brands).toHaveLength(2);
	});
});
