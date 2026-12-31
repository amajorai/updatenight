import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";

// An edit of a story's link moves the story to the key of the new link, so
// the scraper and the admin form find it under the page it really names.

const STORY = "0123456789abcdef01234567";
const OTHER = "0123456789abcdef01234568";
const OLD_LINK = "https://example.com/old";
const NEW_LINK = "https://example.com/new";
const TAKEN_LINK = "https://example.com/taken";

const rows: Doc[] = [];
const model = memoryModel(rows);
const News = { ...model, findByIdAndUpdate: mock(model.findByIdAndUpdate) };

mock.module("@updatenight/db", () => ({
	AuditLog: { create: () => Promise.resolve({}) },
	News,
}));
mock.module("../lib/story-outlet-link.ts", () => ({
	linkCreatedStory: () => Promise.resolve(),
	relinkEditedStory: () => Promise.resolve(),
	storyBeforeEdit: () => Promise.resolve(undefined),
}));
mock.module("../lib/indexnow-publish.ts", () => ({
	notifyNewsPublished: () => Promise.resolve(),
}));

const { adminNews } = await import("./admin-news.ts");

const app = appWithViewer("/admin", adminNews, () => ({
	id: "admin-test-user",
	email: "admin@example.test",
	role: "admin",
}));
const edit = (body: unknown, id = STORY) =>
	app.request(`/admin/news/${id}`, jsonInit("PATCH", body));
const stored = (id = STORY) => rows.find((row) => row._id === id);

beforeEach(() => {
	News.findByIdAndUpdate.mockClear();
	rows.splice(
		0,
		rows.length,
		{
			_id: STORY,
			title: "A story",
			status: "draft",
			sourceUrl: OLD_LINK,
			sourceKey: OLD_LINK,
		},
		{
			_id: OTHER,
			title: "Another story",
			status: "published",
			sourceUrl: TAKEN_LINK,
			sourceKey: TAKEN_LINK,
		}
	);
});

describe("the link of a story an admin edits", () => {
	it("moves the story to the key of the new link", async () => {
		const response = await edit({ sourceUrl: NEW_LINK });

		expect(response.status).toBe(200);
		expect(stored()).toMatchObject({
			sourceUrl: NEW_LINK,
			sourceKey: NEW_LINK,
		});
	});

	it("stores the main form of the link as the key", async () => {
		await edit({ sourceUrl: `${NEW_LINK}?utm_source=mail` });

		expect(stored()?.sourceKey).toBe(NEW_LINK);
	});

	it("refuses the link of another story and writes nothing", async () => {
		const response = await edit({ title: "Changed", sourceUrl: TAKEN_LINK });

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: 'This link is already a story: "Another story".',
			story: { id: OTHER, status: "published" },
		});
		expect(News.findByIdAndUpdate).not.toHaveBeenCalled();
		expect(stored()?.title).toBe("A story");
	});

	it("still saves a repeat of another story when its link stays", async () => {
		// The edit form sends the link along with every save.
		Object.assign(stored() ?? {}, {
			sourceUrl: TAKEN_LINK,
			sourceKey: undefined,
		});
		const response = await edit({ title: "Changed", sourceUrl: TAKEN_LINK });

		expect(response.status).toBe(200);
		expect(stored()?.title).toBe("Changed");
		expect(stored()?.sourceKey).toBeUndefined();
	});

	it("says so when another story takes the link during the save", async () => {
		News.findByIdAndUpdate.mockImplementationOnce(() => {
			throw Object.assign(new Error("E11000"), { code: 11_000 });
		});
		const response = await edit({ sourceUrl: NEW_LINK });

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: "This link is already a story.",
		});
	});

	it("answers 404 to a story that is gone", async () => {
		const response = await edit(
			{ sourceUrl: NEW_LINK },
			"0123456789abcdef01234569"
		);

		expect(response.status).toBe(404);
	});
});
