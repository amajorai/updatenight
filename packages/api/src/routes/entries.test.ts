import { beforeEach, describe, expect, it, mock } from "bun:test";

interface TestEntry {
	_id: { toString(): string };
	kind: string;
	slug: string;
	status: "draft" | "published";
}

const publishedEntryId = "a".repeat(24);
const draftEntryId = "b".repeat(24);
const entries: TestEntry[] = [
	{
		_id: { toString: () => publishedEntryId },
		kind: "tool",
		slug: "published-tool",
		status: "published",
	},
	{
		_id: { toString: () => draftEntryId },
		kind: "tool",
		slug: "draft-tool",
		status: "draft",
	},
];
const createdRequests: Record<string, unknown>[] = [];
const findOne = mock(
	(query: { kind: string; slug: string; status?: TestEntry["status"] }) => ({
		select: async () =>
			entries.find(
				(entry) =>
					entry.kind === query.kind &&
					entry.slug === query.slug &&
					(!query.status || entry.status === query.status)
			) ?? null,
	})
);
const exists = mock(
	async (query: { _id: string; status: TestEntry["status"] }) =>
		entries.some(
			(entry) =>
				entry._id.toString() === query._id && entry.status === query.status
		)
);
const create = mock((request: Record<string, unknown>) => {
	createdRequests.push(request);
	return request;
});
// Stands in for the Mongo budget counters behind public write admission.
const reserveBudget = mock(async () => ({
	modifiedCount: 1,
	upsertedCount: 0,
}));
const createIndex = mock(async () => "index");
const budgetCollection = { createIndex, updateOne: reserveBudget };
const connectMongo = mock(async () => ({
	connection: {
		getClient: () => ({
			db: () => ({ collection: () => budgetCollection }),
		}),
	},
}));

mock.module("@updatenight/db", () => ({
	connectMongo,
	Entry: { exists, findOne },
	UpdateRequest: { create },
	View: { collection: { createIndex } },
}));

const { entries: entriesRoute } = await import("./entries.ts");

beforeEach(() => {
	createdRequests.length = 0;
	findOne.mockClear();
	exists.mockClear();
	create.mockClear();
	reserveBudget.mockClear();
	reserveBudget.mockImplementation(async () => ({
		modifiedCount: 1,
		upsertedCount: 0,
	}));
});

describe("public entry update requests", () => {
	it("stores a trimmed request for a published entry", async () => {
		const response = await entriesRoute.request(
			"/tool/published-tool/update-requests",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					reasons: ["broken-links"],
					comment: "  The homepage link is broken.  ",
				}),
			}
		);

		expect(response.status).toBe(201);
		expect(findOne).toHaveBeenCalledWith({
			kind: "tool",
			slug: "published-tool",
			status: "published",
		});
		expect(createdRequests).toEqual([
			{
				entryId: publishedEntryId,
				reasons: ["broken-links"],
				comment: "The homepage link is broken.",
			},
		]);
	});

	it("does not accept reports about unpublished entries", async () => {
		const response = await entriesRoute.request(
			"/tool/draft-tool/update-requests",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ reasons: ["outdated-info"] }),
			}
		);

		expect(response.status).toBe(404);
		expect(create).not.toHaveBeenCalled();
	});

	it("answers 429 without storing once the request budget is spent", async () => {
		reserveBudget.mockImplementation(async () => ({
			modifiedCount: 0,
			upsertedCount: 0,
		}));
		const response = await entriesRoute.request(
			"/tool/published-tool/update-requests",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ reasons: ["outdated-info"] }),
			}
		);

		expect(response.status).toBe(429);
		expect(create).not.toHaveBeenCalled();
	});

	it("requires at least one supported reason", async () => {
		const response = await entriesRoute.request(
			"/tool/published-tool/update-requests",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ reasons: ["made-up-reason"] }),
			}
		);

		expect(response.status).toBe(400);
		expect(create).not.toHaveBeenCalled();
	});
});
