import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
	audits,
	claimRequest,
	createEntry,
	createRequest,
	findUsers,
	indexPublishedEntry,
	jsonBody,
	resetToolRequestFixtures,
	restoreToolRequestFixtures,
	reviewNow,
	stubs,
	tellRequester,
	toolRequests,
	updateEntry,
	updateRequest,
} from "./tool-requests.fixtures.ts";

beforeEach(resetToolRequestFixtures);
afterEach(restoreToolRequestFixtures);

const ID = "64b7f0c2a1d3e4f5a6b7c8d9";
const ADMIN_ID = "64b7f0c2a1d3e4f5a6b7c8aa";
const draft = {
	kind: "tool",
	name: "Vector Search",
	tagline: "Search vectors.",
	description: "Finds similar items.",
	homepageUrl: "https://vectors.example.test",
	categories: [],
	tags: [],
	pricing: "unknown",
};

function post(path: string, body?: unknown) {
	return toolRequests.request(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: jsonBody(body ?? {}),
	});
}

function asAdmin() {
	stubs.currentRole = "admin";
	stubs.currentUser = {
		id: ADMIN_ID,
		email: "admin@example.test",
		role: "admin",
	};
}

describe("asking for a link the directory already has", () => {
	it("answers 409 with the listed entry and stores nothing", async () => {
		stubs.listedEntries = [
			{
				_id: "e1",
				kind: "tool",
				name: "Vector Search",
				slug: "vector-search",
				homepageUrl: "https://www.vectors.example.test/",
				status: "published",
			},
		];
		const response = await post("/", { url: "http://vectors.example.test" });

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: "This is already in the directory.",
			reason: "listed",
			entry: {
				entryId: "e1",
				kind: "tool",
				name: "Vector Search",
				slug: "vector-search",
			},
		});
		expect(createRequest).not.toHaveBeenCalled();
	});

	it("tells the requester when the link already waits for review", async () => {
		const waiting = {
			url: "https://vectors.example.test",
			urlKey: "vectors.example.test",
		};
		stubs.waitingRequests = [{ ...waiting, userId: "request-user" }];
		const own = await post("/", { url: "https://vectors.example.test/" });
		expect(own.status).toBe(409);
		expect(((await own.json()) as { error: string }).error).toBe(
			"You already asked for this link. It is waiting for review."
		);

		stubs.waitingRequests = [{ ...waiting, userId: "someone-else" }];
		const other = await post("/", { url: "https://vectors.example.test/" });
		expect(((await other.json()) as { error: string }).error).toBe(
			"Someone already asked for this link. It is waiting for review."
		);
		expect(createRequest).not.toHaveBeenCalled();
	});
});

describe("admin queue decisions", () => {
	it("is for admins only", async () => {
		stubs.storedRequest = {
			_id: ID,
			status: "pending",
			url: draft.homepageUrl,
		};
		for (const action of [
			"approve",
			"reject",
			"reopen",
			"draft",
			"ai-review",
		]) {
			const response = await post(`/admin/${ID}/${action}`, {
				reason: "Not an AI tool.",
			});
			expect(response.status).toBe(403);
		}
		expect(claimRequest).not.toHaveBeenCalled();
		expect(createEntry).not.toHaveBeenCalled();
	});

	it("approves: claims the request, publishes the entry and logs it", async () => {
		asAdmin();
		stubs.storedRequest = {
			_id: ID,
			status: "pending",
			url: draft.homepageUrl,
			userId: "request-user",
			draft,
		};
		const response = await post(`/admin/${ID}/approve`);

		expect(response.status).toBe(200);
		const body = (await response.json()) as { entry: { slug: string } };
		expect(body.entry.slug).toBe("vector-search");
		expect(claimRequest.mock.calls[0]?.[0]).toEqual({
			_id: ID,
			status: "pending",
		});
		expect(createEntry.mock.calls[0]?.[0]).toMatchObject({
			kind: "tool",
			slug: "vector-search",
			status: "published",
			source: { kind: "manual", ref: `tool-request:${ID}` },
		});
		// It can be found in search at once, not after the next nightly job.
		expect(indexPublishedEntry.mock.calls).toEqual([
			["64b7f0c2a1d3e4f5a6b7c8e0"],
		]);
		expect(tellRequester.mock.calls).toEqual([
			[
				{
					deciderId: ADMIN_ID,
					entry: expect.objectContaining({
						kind: "tool",
						slug: "vector-search",
					}),
					name: "Vector Search",
					requestId: ID,
					userId: "request-user",
				},
			],
		]);
		expect(audits).toEqual([
			{
				actorId: ADMIN_ID,
				action: "tool-request.approve",
				targetId: ID,
				meta: {
					from: "pending",
					to: "approved",
					entryId: "64b7f0c2a1d3e4f5a6b7c8e0",
				},
			},
		]);
	});

	it("refuses to approve a listed duplicate unless told to add it anyway", async () => {
		asAdmin();
		stubs.storedRequest = {
			_id: ID,
			status: "pending",
			url: draft.homepageUrl,
			draft,
		};
		stubs.listedEntries = [
			{ _id: "e1", kind: "tool", name: "Vector Search", slug: "vector-search" },
		];
		const refused = await post(`/admin/${ID}/approve`);
		expect(refused.status).toBe(409);
		expect(claimRequest).not.toHaveBeenCalled();

		const forced = await post(`/admin/${ID}/approve`, { force: true });
		expect(forced.status).toBe(200);
		expect(createEntry).toHaveBeenCalledTimes(1);
	});

	it("does not create an entry when another admin decided first", async () => {
		asAdmin();
		stubs.storedRequest = {
			_id: ID,
			status: "pending",
			url: draft.homepageUrl,
			draft,
		};
		stubs.claimResult = null;
		const response = await post(`/admin/${ID}/approve`);

		expect(response.status).toBe(409);
		expect(createEntry).not.toHaveBeenCalled();
		expect(indexPublishedEntry).not.toHaveBeenCalled();
		expect(audits).toEqual([]);
	});

	it("refuses to approve a draft without a tagline", async () => {
		asAdmin();
		stubs.storedRequest = {
			_id: ID,
			status: "pending",
			url: draft.homepageUrl,
			draft: { ...draft, tagline: "" },
		};
		const response = await post(`/admin/${ID}/approve`);
		expect(response.status).toBe(400);
		expect(claimRequest).not.toHaveBeenCalled();
	});

	it("rejects with a reason the requester will see, and needs one", async () => {
		asAdmin();
		stubs.storedRequest = {
			_id: ID,
			status: "pending",
			url: draft.homepageUrl,
		};
		expect((await post(`/admin/${ID}/reject`, { reason: "" })).status).toBe(
			400
		);

		const response = await post(`/admin/${ID}/reject`, {
			reason: "Not an AI tool.",
		});
		expect(response.status).toBe(200);
		expect(claimRequest.mock.calls[0]?.[1]).toMatchObject({
			$set: { status: "rejected", rejectionReason: "Not an AI tool." },
			$unset: { decisionSeenAt: 1 },
		});
		expect(tellRequester.mock.calls[0]?.[0]).toMatchObject({
			entry: null,
			name: draft.homepageUrl,
			reason: "Not an AI tool.",
			requestId: ID,
		});
		expect(audits[0]).toMatchObject({
			action: "tool-request.reject",
			meta: { from: "pending", to: "rejected", reason: "Not an AI tool." },
		});
	});

	it("will not decide a request twice", async () => {
		asAdmin();
		stubs.storedRequest = {
			_id: ID,
			status: "approved",
			url: draft.homepageUrl,
		};
		const response = await post(`/admin/${ID}/reject`, {
			reason: "Changed my mind.",
		});
		expect(response.status).toBe(409);
		expect(claimRequest).not.toHaveBeenCalled();
	});

	it("undoes an approval: back to waiting and the entry archived", async () => {
		asAdmin();
		stubs.storedRequest = {
			_id: ID,
			status: "approved",
			url: draft.homepageUrl,
			entry: {
				entryId: "64b7f0c2a1d3e4f5a6b7c8e0",
				kind: "tool",
				name: "Vector Search",
				slug: "vector-search",
			},
		};
		const response = await post(`/admin/${ID}/reopen`);

		expect(response.status).toBe(200);
		expect(claimRequest.mock.calls[0]?.[1]).toMatchObject({
			$set: { status: "pending" },
		});
		expect(updateEntry).toHaveBeenCalledWith(
			{ _id: "64b7f0c2a1d3e4f5a6b7c8e0", "source.ref": `tool-request:${ID}` },
			{ $set: { status: "archived" } }
		);
		expect(audits[0]).toMatchObject({
			action: "tool-request.reopen",
			meta: { from: "approved", to: "pending" },
		});
	});

	it("saves an admin's draft so the AI check never replaces it", async () => {
		asAdmin();
		stubs.storedRequest = {
			_id: ID,
			status: "pending",
			url: draft.homepageUrl,
		};
		const response = await post(`/admin/${ID}/draft`, draft);

		expect(response.status).toBe(200);
		expect(updateRequest.mock.calls[0]?.[1]).toMatchObject({
			$set: { draftSource: "admin", draft: { name: "Vector Search" } },
		});
	});

	it("runs the AI check again only for a waiting request", async () => {
		asAdmin();
		stubs.storedRequest = {
			_id: ID,
			status: "rejected",
			url: draft.homepageUrl,
		};
		expect((await post(`/admin/${ID}/ai-review`)).status).toBe(409);

		stubs.storedRequest = {
			_id: ID,
			status: "pending",
			url: draft.homepageUrl,
		};
		expect((await post(`/admin/${ID}/ai-review`)).status).toBe(200);
		expect(reviewNow).toHaveBeenCalledWith(ID);
	});

	it("answers 404 for a malformed or unknown id", async () => {
		asAdmin();
		expect((await post("/admin/nope/approve")).status).toBe(404);
		stubs.storedRequest = null;
		expect(
			(await post(`/admin/${ID}/reject`, { reason: "Spam link." })).status
		).toBe(404);
	});

	it("lists requests with who sent them", async () => {
		asAdmin();
		stubs.storedRequests = (filter) =>
			"$nor" in filter
				? [{ _id: ID, status: "pending", userId: "64b7f0c2a1d3e4f5a6b7c8bb" }]
				: [];
		stubs.users = [
			{
				_id: "64b7f0c2a1d3e4f5a6b7c8bb",
				name: "Ada",
				email: "ada@example.test",
			},
		];
		const response = await toolRequests.request("/admin");
		const rows = (await response.json()) as { requester: unknown }[];

		expect(rows[0]?.requester).toEqual({
			name: "Ada",
			email: "ada@example.test",
		});
		expect(findUsers).toHaveBeenCalledWith({
			_id: { $in: ["64b7f0c2a1d3e4f5a6b7c8bb"] },
		});
	});
});
