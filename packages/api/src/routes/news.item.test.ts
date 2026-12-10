import { beforeEach, describe, expect, it } from "bun:test";
import {
	findCalls,
	findNews,
	news,
	newsLog,
	resetNewsFixtures,
	stubs,
} from "./news.fixtures.ts";

beforeEach(resetNewsFixtures);

const STORY_ID = "6b191bdc2ce3e58ec802e448";

describe("one news story", () => {
	it("answers a published story with its outlet, never the reference", async () => {
		stubs.newsItems = [
			{ _id: STORY_ID, title: "A release", brandId: "brand-1" },
		];
		stubs.brands = [{ _id: "brand-1", name: "The Verge", slug: "the-verge" }];

		const response = await news.request(`/${STORY_ID}`);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			_id: STORY_ID,
			title: "A release",
			outlet: { name: "The Verge", slug: "the-verge" },
		});
		expect(findCalls[0]?.filter).toEqual({
			status: "published",
			_id: STORY_ID,
		});
		expect(newsLog.limit).toBe(1);
		expect(newsLog.select).toContain("keyTakeaways");
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=300, s-maxage=300"
		);
	});

	it("answers 404 for a story that is missing or not published", async () => {
		stubs.newsItems = [];

		const response = await news.request(`/${STORY_ID}`);

		expect(response.status).toBe(404);
	});

	it("answers 404 for an id that is no ObjectId without a query", async () => {
		for (const id of [
			"news-1",
			"abc",
			`${STORY_ID}0`,
			"zz191bdc2ce3e58ec802e448",
		]) {
			expect((await news.request(`/${id}`)).status).toBe(404);
		}
		expect(findNews).not.toHaveBeenCalled();
	});

	it("keeps the categories route ahead of the story route", async () => {
		const response = await news.request("/categories");

		expect(response.status).toBe(200);
	});
});
