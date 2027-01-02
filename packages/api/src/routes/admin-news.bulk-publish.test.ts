import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";

// An admin publishes several stories from a list that may be older than the
// last cleanup, which merges repeats into the story they repeat.

const KEPT = "0123456789abcdef01234567";
const DRAFT = "0123456789abcdef01234568";
const REPEAT = "0123456789abcdef01234569";

const rows: Doc[] = [];

mock.module("@updatenight/db", () => ({ News: memoryModel(rows) }));
mock.module("../lib/indexnow-publish.ts", () => ({
	notifyNewsPublished: () => Promise.resolve(),
}));

const { adminNews } = await import("./admin-news.ts");

const app = appWithViewer("/admin", adminNews, () => ({
	id: "admin-test-user",
	email: "admin@example.test",
	role: "admin",
}));
const publish = (ids: string[]) =>
	app.request("/admin/news/bulk-publish", jsonInit("POST", { ids }));
const statuses = () => rows.map((row) => row.status);

beforeEach(() => {
	rows.splice(
		0,
		rows.length,
		{ _id: KEPT, status: "published" },
		{ _id: DRAFT, status: "draft" },
		{ _id: REPEAT, duplicateOf: KEPT, status: "archived" }
	);
});

describe("publishing several stories at once", () => {
	it("publishes the drafts", async () => {
		const response = await publish([KEPT, DRAFT]);

		expect(response.status).toBe(200);
		expect(statuses()).toEqual(["published", "published", "archived"]);
	});

	it("says that a story was merged and publishes none of them", async () => {
		const response = await publish([DRAFT, REPEAT]);

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: "1 selected story was merged into another one. Reload the list.",
		});
		expect(statuses()).toEqual(["published", "draft", "archived"]);
	});
});
