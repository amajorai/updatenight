import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";

type Row = Record<string, unknown>;

const ID = "64b7f0c2a1d3e4f5a6b7c8e0";
const stored = {
	_id: { toString: () => ID },
	kind: "tool",
	name: "Vector Search",
	tagline: "Search vectors.",
	status: "published",
};
let found: Row | null = stored;
const findOne = mock((_filter: Row) => fakeQuery(() => found));
const deleteMany = mock((_filter: Row) => Promise.resolve({}));
const updateMany = mock((_filter: Row, _update: Row) => Promise.resolve({}));
let running: Row[] = [];
const embedEntry = mock((_entry: Row) => Promise.resolve());
const deleteEntryChunks = mock((_ids: readonly string[]) => Promise.resolve());

mock.module("@updatenight/ai", () => ({ embedEntry }));
mock.module("@updatenight/db", () => ({
	deleteEntryChunks,
	Entry: {
		deleteMany,
		find: () => fakeQuery([{ _id: "child-1" }]),
		findOne,
	},
	News: { updateMany },
	Save: { deleteMany },
	Sponsorship: { deleteMany, find: () => fakeQuery(() => running) },
}));

const { indexPublishedEntry } = await import("./entry-index.ts");
const { hardDeleteEntries } = await import("./entry-hard-delete.ts");

const settings = savedEnv(
	"GOOGLE_GENERATIVE_AI_API_KEY",
	"OPENCODE_API_KEY",
	"POSTGRES_URL"
);

beforeEach(() => {
	process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-embedding-key";
	process.env.POSTGRES_URL = "postgres://vectors.test/db";
	found = stored;
	running = [];
	for (const fn of [findOne, deleteMany, embedEntry, deleteEntryChunks]) {
		fn.mockClear();
	}
});
afterEach(() => settings.restore());

describe("the search index of a published entry", () => {
	it("gets the entry as it is stored", async () => {
		await indexPublishedEntry(ID);

		expect(findOne).toHaveBeenCalledWith({ _id: ID, status: "published" });
		expect(embedEntry).toHaveBeenCalledWith({ ...stored, _id: ID });
	});

	it("gets nothing for an entry that is not public any more", async () => {
		found = null;
		await indexPublishedEntry(ID);

		expect(embedEntry).not.toHaveBeenCalled();
	});

	it("is left alone while search by meaning is not set up", async () => {
		delete process.env.POSTGRES_URL;
		await indexPublishedEntry(ID);

		expect(findOne).not.toHaveBeenCalled();
		expect(embedEntry).not.toHaveBeenCalled();
	});

	it("logs a failure and does not throw", async () => {
		embedEntry.mockImplementationOnce(() =>
			Promise.reject(new Error("provider down"))
		);
		const { lines } = await withLoggedErrors(() => indexPublishedEntry(ID));

		expect(lines).toEqual([
			`[search-index] indexing ${ID} failed: provider down`,
		]);
	});
});

describe("deleting entries for good", () => {
	it("takes them and their components out of the search index", async () => {
		expect(await hardDeleteEntries([ID])).toBeNull();

		expect(deleteEntryChunks.mock.calls).toEqual([[[ID, "child-1"]]]);
	});

	it("still deletes when the index cannot be reached", async () => {
		deleteEntryChunks.mockImplementationOnce(() =>
			Promise.reject(new Error("no connection"))
		);
		const { result, lines } = await withLoggedErrors(() =>
			hardDeleteEntries([ID])
		);

		expect(result).toBeNull();
		expect(deleteMany).toHaveBeenCalledTimes(3);
		expect(lines).toHaveLength(1);
	});

	it("keeps the index when a sponsorship still runs, and without Postgres", async () => {
		running = [{ _id: "sponsorship-1" }];
		expect(await hardDeleteEntries([ID])).toContain("sponsorship");

		running = [];
		delete process.env.POSTGRES_URL;
		expect(await hardDeleteEntries([ID])).toBeNull();

		expect(deleteEntryChunks).not.toHaveBeenCalled();
	});
});
