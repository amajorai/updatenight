import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";

const SITE = "https://site.example.test";
const filters: unknown[] = [];
let found: Record<string, unknown>[] = [];
const componentReads: unknown[] = [];

// Entries and news stories are read the same way.
const records = {
	find: (filter: unknown) => {
		filters.push(filter);
		return { select: () => ({ lean: () => Promise.resolve(found) }) };
	},
};
mock.module("@updatenight/db", () => ({ Entry: records, News: records }));
mock.module("./indexable-components.ts", () => ({
	indexableComponents: (options: unknown) => {
		componentReads.push(options);
		return Promise.resolve(new Set(["button"]));
	},
}));

const { notifyEntriesPublished, notifyNewsPublished } = await import(
	"./indexnow-publish.ts"
);

const original = savedEnv("INDEXNOW_ENABLED", "INDEXNOW_KEY", "SITE_URL");
const realFetch = globalThis.fetch;
const sent: string[][] = [];

beforeEach(() => {
	process.env.INDEXNOW_ENABLED = "true";
	process.env.INDEXNOW_KEY = "abcd1234-key";
	process.env.SITE_URL = SITE;
	filters.length = 0;
	componentReads.length = 0;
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

const component = (name: string) => ({
	_id: name,
	componentLibrarySlug: "acme-ui",
	componentSlug: name,
	kind: "component",
	slug: name,
});

test("a published component is sent once it has enough to show", async () => {
	found = [
		{ _id: "tool", kind: "tool", slug: "atlas" },
		component("button"),
		component("card"),
	];
	await notifyEntriesPublished(["tool", "button", "card"]);

	expect(sent).toEqual([
		[`${SITE}/tools/atlas`, `${SITE}/libraries/acme-ui/button`],
	]);
	// Read anew: the component was published a moment ago.
	expect(componentReads).toEqual([{ fresh: true }]);
});

test("the components are not read for other entries", async () => {
	found = [{ _id: "tool", kind: "tool", slug: "atlas" }];
	await notifyEntriesPublished(["tool"]);

	expect(sent).toEqual([[`${SITE}/tools/atlas`]]);
	expect(componentReads).toEqual([]);
});

test("no database read and no request while IndexNow is off", async () => {
	process.env.INDEXNOW_ENABLED = "false";
	await notifyNewsPublished(["one"]);
	expect(filters).toEqual([]);
	expect(sent).toEqual([]);
});
