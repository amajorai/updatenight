import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";

const SITE = "https://site.example.test";
const filters: unknown[] = [];
let found: { _id: string }[] = [];

const News = {
	find: (filter: unknown) => {
		filters.push(filter);
		return { select: () => ({ lean: () => Promise.resolve(found) }) };
	},
};
mock.module("@updatenight/db", () => ({ News }));

const { notifyNewsPublished } = await import("./indexnow-publish.ts");

const original = savedEnv("INDEXNOW_ENABLED", "INDEXNOW_KEY", "SITE_URL");
const realFetch = globalThis.fetch;
const sent: string[][] = [];

beforeEach(() => {
	process.env.INDEXNOW_ENABLED = "true";
	process.env.INDEXNOW_KEY = "abcd1234-key";
	process.env.SITE_URL = SITE;
	filters.length = 0;
	sent.length = 0;
	found = [];
	globalThis.fetch = mock((_url: string, init: { body: string }) => {
		sent.push(JSON.parse(init.body).urlList);
		return Promise.resolve(new Response(null, { status: 202 }));
	}) as unknown as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

afterAll(original.restore);

test("a published story sends its own page and the news page", async () => {
	found = [{ _id: "one" }, { _id: "two" }];
	await notifyNewsPublished(["one", "two", "draft"]);

	expect(filters).toEqual([
		{ _id: { $in: ["one", "two", "draft"] }, status: "published" },
	]);
	expect(sent).toEqual([
		[`${SITE}/news`, `${SITE}/news/one`, `${SITE}/news/two`],
	]);
});

test("nothing is sent when no story of the list is published", async () => {
	await notifyNewsPublished(["draft"]);
	expect(sent).toEqual([]);
});

test("no database read and no request while IndexNow is off", async () => {
	process.env.INDEXNOW_ENABLED = "false";
	await notifyNewsPublished(["one"]);
	expect(filters).toEqual([]);
	expect(sent).toEqual([]);
});
