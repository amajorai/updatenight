import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";

// The edges of the outlet link of a story saved by an admin: when no lookup
// runs at all, and that no failure ever reaches the save. The admin route
// checks (admin-mutations-route-check.outlets.ts) cover the usual paths.

type Row = Record<string, unknown>;

let storedStory: Row | null = null;
let readFailure: Error | null = null;
let writeFailure: Error | null = null;
let readLog: QueryLog = {};
const findById = mock((_id: string) =>
	fakeQuery(
		() => (readFailure ? Promise.reject(readFailure) : storedStory),
		readLog
	)
);
const updateOne = mock((_filter: Row, _update: Row) =>
	writeFailure
		? Promise.reject(writeFailure)
		: Promise.resolve({ modifiedCount: 1 })
);
const linkStoryOutlet = mock(
	(_sourceUrl: string, _sourceName: string): Promise<string | undefined> =>
		Promise.resolve("brand-outlet")
);

mock.module("@updatenight/db", () => ({ News: { findById, updateOne } }));
mock.module("@updatenight/scraper", () => ({ linkStoryOutlet }));

const { linkCreatedStory, relinkEditedStory, storyBeforeEdit } = await import(
	"./story-outlet-link.ts"
);

const SOURCE = "https://news.example.test/item";

beforeEach(() => {
	storedStory = null;
	readFailure = null;
	writeFailure = null;
	readLog = {};
	findById.mockClear();
	updateOne.mockClear();
	linkStoryOutlet.mockClear();
	linkStoryOutlet.mockImplementation(() => Promise.resolve("brand-outlet"));
});

describe("the outlet of a created story", () => {
	it("is looked up by the address and the name, then written to the story", async () => {
		await linkCreatedStory({
			_id: "story-1",
			sourceName: "Example News",
			sourceUrl: SOURCE,
		});

		expect(linkStoryOutlet.mock.calls[0]?.slice(0, 2)).toEqual([
			SOURCE,
			"Example News",
		]);
		expect(updateOne.mock.calls).toEqual([
			[{ _id: "story-1" }, { $set: { brandId: "brand-outlet" } }],
		]);
	});

	it.each([
		["no address", {}],
		["an empty address", { sourceUrl: "" }],
		["an address that is no text", { sourceUrl: { $ne: null } }],
	])("is not looked up for a story with %s", async (_name, fields) => {
		await linkCreatedStory({ _id: "story-1", ...fields });

		expect(linkStoryOutlet).not.toHaveBeenCalled();
		expect(updateOne).not.toHaveBeenCalled();
	});

	it("is looked up with an empty name when the name is no text", async () => {
		await linkCreatedStory({
			_id: "story-1",
			sourceName: 7,
			sourceUrl: SOURCE,
		});

		expect(linkStoryOutlet.mock.calls[0]?.slice(0, 2)).toEqual([SOURCE, ""]);
	});

	it("writes nothing when the address names no outlet", async () => {
		linkStoryOutlet.mockImplementation(() => Promise.resolve(undefined));

		await linkCreatedStory({ _id: "story-1", sourceUrl: SOURCE });

		expect(updateOne).not.toHaveBeenCalled();
	});

	it("never fails the save: a failed lookup and a failed write are logged", async () => {
		linkStoryOutlet.mockImplementationOnce(() =>
			Promise.reject(new Error("lookup failed"))
		);
		const lookup = await withLoggedErrors(() =>
			linkCreatedStory({ _id: "story-1", sourceUrl: SOURCE })
		);
		writeFailure = new Error("write refused");
		const write = await withLoggedErrors(() =>
			linkCreatedStory({ _id: "story-2", sourceUrl: SOURCE })
		);

		expect(lookup.lines).toEqual([
			"[admin] outlet link of story story-1 failed: lookup failed",
		]);
		expect(write.lines).toEqual([
			"[admin] outlet link of story story-2 failed: write refused",
		]);
	});
});

describe("what a story held before an edit", () => {
	it("is read, address and outlet only, when the edit names an address", async () => {
		storedStory = { brandId: "brand-old", sourceUrl: SOURCE };

		expect(await storyBeforeEdit("story-1", { sourceUrl: SOURCE })).toEqual(
			storedStory
		);
		expect(findById).toHaveBeenCalledWith("story-1");
		expect(readLog.select).toBe("sourceUrl brandId");
	});

	it.each([
		["names no address", { title: "New" }],
		["names the outlet itself", { brandId: "brand-x", sourceUrl: SOURCE }],
		["names an address that is no text", { sourceUrl: 5 }],
		["is no object", "sourceUrl"],
		["is null", null],
	])("is not read when the edit %s", async (_name, edit) => {
		expect(await storyBeforeEdit("story-1", edit)).toBeUndefined();
		expect(findById).not.toHaveBeenCalled();
	});

	it("is undefined for an unknown story and for an id that cannot be read", async () => {
		expect(
			await storyBeforeEdit("story-1", { sourceUrl: SOURCE })
		).toBeUndefined();

		readFailure = new Error("Cast to ObjectId failed");

		expect(
			await storyBeforeEdit("not-an-id", { sourceUrl: SOURCE })
		).toBeUndefined();
	});
});

describe("the outlet of an edited story", () => {
	const edited = { _id: "story-1", sourceName: "Example", sourceUrl: SOURCE };

	it("is left alone when nothing was read before the edit", async () => {
		await relinkEditedStory(edited, undefined);

		expect(linkStoryOutlet).not.toHaveBeenCalled();
		expect(updateOne).not.toHaveBeenCalled();
	});

	it("is left alone when the address stayed and the story has an outlet", async () => {
		await relinkEditedStory(edited, {
			brandId: "brand-old",
			sourceUrl: SOURCE,
		});

		expect(linkStoryOutlet).not.toHaveBeenCalled();
	});

	it("is set when the address changed, or when the story had none", async () => {
		await relinkEditedStory(edited, {
			brandId: "brand-old",
			sourceUrl: "https://old.example.test/item",
		});
		await relinkEditedStory(edited, { sourceUrl: SOURCE });

		expect(updateOne.mock.calls).toEqual([
			[{ _id: "story-1" }, { $set: { brandId: "brand-outlet" } }],
			[{ _id: "story-1" }, { $set: { brandId: "brand-outlet" } }],
		]);
	});

	it("is taken off when the new address names none, and only if there was one", async () => {
		linkStoryOutlet.mockImplementation(() => Promise.resolve(undefined));

		await relinkEditedStory(edited, {
			sourceUrl: "https://old.example.test/a",
		});

		expect(updateOne).not.toHaveBeenCalled();

		await relinkEditedStory(edited, {
			brandId: "brand-old",
			sourceUrl: "https://old.example.test/a",
		});

		expect(updateOne.mock.calls).toEqual([
			[{ _id: "story-1" }, { $unset: { brandId: 1 } }],
		]);
	});

	it("never fails the save when the write fails", async () => {
		writeFailure = new Error("write refused");
		const { lines } = await withLoggedErrors(() =>
			relinkEditedStory(edited, { sourceUrl: "https://old.example.test/a" })
		);

		expect(lines).toEqual([
			"[admin] outlet link of story story-1 failed: write refused",
		]);
	});
});
