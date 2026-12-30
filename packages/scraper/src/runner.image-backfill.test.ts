import { afterAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { applyUpdate, type Doc } from "@updatenight/db/testing/memory-mongo";
import { FakeEntryModel } from "./testing/fake-entry-model.ts";

// The admin image fill: which entries a run looks at. The pages, the browser
// and the database are stubbed.
const UPDATED_AT = new Date("2026-01-01T00:00:00.000Z");
const LONG_AGO = new Date("2026-02-01T00:00:00.000Z");
const LATELY = new Date("2026-03-01T00:00:00.000Z");

/** The query subset of the fill, with mongoose's updated date. */
class ImageEntryModel extends FakeEntryModel {
	failingId?: string;

	findByIdAndUpdate(id: unknown, update: Doc) {
		if (id === this.failingId) {
			return Promise.reject(new Error("write refused"));
		}
		return this.updateOne({ _id: id }, update);
	}

	override updateOne(
		filter: Doc,
		update: Doc,
		options?: { timestamps?: boolean }
	) {
		const doc = this.docs.find((row) => row._id === filter._id);
		if (doc && options?.timestamps !== false) {
			applyUpdate(doc, { $set: { updatedAt: new Date() } });
		}
		return super.updateOne(filter, update);
	}
}

const model = new ImageEntryModel();
let looked: string[] = [];
let withImage = new Set<string>();

mock.module("@updatenight/db", () => ({ Entry: model }));
mock.module("@updatenight/ai", () => ({
	capturePageImages: (url: string) => {
		looked.push(url);
		return Promise.resolve(
			withImage.has(url)
				? { ogImage: `${url}/og.png`, screenshots: [`${url}/shot.png`] }
				: { screenshots: [] }
		);
	},
}));

const { backfillImages } = await import("./runner.ts");

const fetchPage = spyOn(globalThis, "fetch").mockImplementation((() =>
	Promise.resolve(
		new Response("<title>t</title>")
	)) as unknown as typeof fetch);
afterAll(() => {
	fetchPage.mockRestore();
});

const pageOf = (name: string) => `https://${name}.dev`;

function entry(name: string, imagesCheckedAt?: Date): Doc {
	return {
		_id: name,
		homepageUrl: pageOf(name),
		kind: "tool",
		slug: name,
		status: "published",
		updatedAt: UPDATED_AT,
		...(imagesCheckedAt ? { imagesCheckedAt } : {}),
	};
}

const stored = (name: string) => model.docs.find((doc) => doc._id === name);

beforeEach(() => {
	model.docs = [];
	model.failingId = undefined;
	looked = [];
	withImage = new Set();
});

test("looks at never-checked entries first, then the ones checked longest ago", async () => {
	model.docs = [
		entry("lately", LATELY),
		entry("long-ago", LONG_AGO),
		entry("never"),
	];

	await backfillImages(2);

	expect(looked).toEqual([pageOf("never"), pageOf("long-ago")]);
});

test("a run goes on with other entries when the last ones had no picture", async () => {
	model.docs = [entry("a"), entry("b"), entry("c")];

	expect(await backfillImages(2)).toEqual({
		processed: 2,
		updated: 0,
		errors: 0,
	});
	await backfillImages(2);

	expect(looked).toEqual(["a", "b", "c", "a"].map(pageOf));
	expect(stored("b")?.imagesCheckedAt).toBeInstanceOf(Date);
	// A check alone is not a change of the entry.
	expect(stored("b")?.updatedAt).toEqual(UPDATED_AT);
});

test("an entry that failed gets the date too", async () => {
	model.docs = [entry("broken"), entry("found")];
	model.failingId = "broken";
	withImage = new Set([pageOf("broken"), pageOf("found")]);

	expect(await backfillImages(5)).toEqual({
		processed: 2,
		updated: 1,
		errors: 1,
	});

	expect(stored("broken")?.imagesCheckedAt).toBeInstanceOf(Date);
	expect(stored("broken")?.updatedAt).toEqual(UPDATED_AT);
	expect(stored("found")).toMatchObject({
		ogImage: `${pageOf("found")}/og.png`,
		screenshots: [`${pageOf("found")}/shot.png`],
	});
	// The found one has its pictures now, so only the other is looked at again.
	looked = [];
	await backfillImages(5);
	expect(looked).toEqual([pageOf("broken")]);
});
