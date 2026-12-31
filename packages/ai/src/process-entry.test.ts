import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";

const ID = "64b7f0c2a1d3e4f5a6b7c8e0";
const stored: Record<string, unknown> = {
	_id: ID,
	kind: "tool",
	name: "Vector Search",
	tagline: "Search vectors.",
	homepageUrl: "https://vectors.example.test",
};
let status = "published";
const embedEntry = mock((_entry: Record<string, unknown>) => Promise.resolve());
const updateEntry = mock(() => Promise.resolve(null));

mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	Entry: {
		findById: () => fakeQuery(() => ({ ...stored, status })),
		findByIdAndUpdate: updateEntry,
	},
	ExtractionCache: { findOne: () => fakeQuery(null) },
}));
mock.module("./embed.ts", () => ({ embedEntry }));
// The AI step fails for every page.
mock.module("./extract-fetch.ts", () => ({
	captureImages: () => Promise.resolve({}),
	fetchPageContent: () => Promise.reject(new Error("page not readable")),
	getExtractionCache: () => Promise.resolve(null),
	setExtractionCache: () => Promise.resolve(),
	withRetry: (run: () => unknown) => run(),
	withTimeout: (run: unknown) => run,
}));

const { processEntryById } = await import("./extract.ts");

beforeEach(() => {
	embedEntry.mockClear();
	spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => mock.restore());

test("a published entry is indexed as it is when the AI step fails", async () => {
	status = "published";
	expect(await processEntryById(ID)).toEqual({
		ok: false,
		error: "page not readable",
	});
	expect(updateEntry).not.toHaveBeenCalled();
	expect(embedEntry.mock.calls).toEqual([[{ ...stored, status }]]);
});

test("a draft is not indexed when the AI step fails", async () => {
	status = "draft";
	expect((await processEntryById(ID)).ok).toBe(false);
	expect(embedEntry).not.toHaveBeenCalled();
});
