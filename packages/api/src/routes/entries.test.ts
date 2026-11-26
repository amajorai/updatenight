import { beforeEach, describe, expect, it, mock } from "bun:test";

interface TestEntry {
	_id: { toString(): string };
	kind: string;
	slug: string;
	status: "draft" | "published";
}

const entries: TestEntry[] = [
	{
		_id: { toString: () => "published-entry-id" },
		kind: "tool",
		slug: "published-tool",
		status: "published",
	},
	{
		_id: { toString: () => "draft-entry-id" },
		kind: "tool",
		slug: "draft-tool",
		status: "draft",
	},
];
const createdRequests: Record<string, unknown>[] = [];
const findOne = mock(
	(query: { kind: string; slug: string; status?: TestEntry["status"] }) => ({
		select: () => ({
			lean: async () =>
				entries.find(
					(entry) =>
						entry.kind === query.kind &&
						entry.slug === query.slug &&
						(!query.status || entry.status === query.status)
				) ?? null,
		}),
	})
);
const create = mock((request: Record<string, unknown>) => {
	createdRequests.push(request);
	return request;
});

mock.module("@updatenight/db", () => ({
	Entry: { findOne },
	UpdateRequest: { create },
}));

const { entries: entriesRoute } = await import("./entries.ts");

beforeEach(() => {
	createdRequests.length = 0;
	findOne.mockClear();
	create.mockClear();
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
				entryId: "published-entry-id",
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
