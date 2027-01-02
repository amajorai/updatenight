import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
	budget,
	CheckoutNotConfiguredError,
	countRequests,
	createFastTrackCheckout,
	createRequest,
	FastTrackRefusedError,
	fetchPreview,
	findRequests,
	finds,
	jsonBody,
	nativeFetch,
	resetToolRequestFixtures,
	restoreToolRequestFixtures,
	scheduleReview,
	stubs,
	toolRequests,
	updateRequest,
	updateRequests,
} from "./tool-requests.fixtures.ts";

beforeEach(resetToolRequestFixtures);
afterEach(restoreToolRequestFixtures);

describe("tool request workflows", () => {
	it("loads preview metadata only through the bounded public fetcher", async () => {
		const response = await toolRequests.request("/og-preview", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ url: "https://vectors.example.test" }),
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			ogTitle: "Vector Search & Tools",
			ogDescription: "Useful tools",
			ogImage: "https://cdn.example.test/preview.png",
		});
		expect(fetchPreview).toHaveBeenCalledWith("https://vectors.example.test");
		expect(nativeFetch).not.toHaveBeenCalled();
	});

	it("does not fetch a private destination when preview validation rejects it", async () => {
		const response = await toolRequests.request("/og-preview", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ url: "https://private.example.test" }),
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			ogTitle: null,
			ogDescription: null,
			ogImage: null,
		});
		expect(fetchPreview).toHaveBeenCalledWith("https://private.example.test");
		expect(nativeFetch).not.toHaveBeenCalled();
	});

	it("creates a pending tool request for the signed-in user", async () => {
		const response = await toolRequests.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({
				note: "Please add this catalog entry.",
				ogTitle: "Vector Search",
				url: "https://vectors.example.test",
			}),
		});

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual({ ok: true });
		expect(createRequest).toHaveBeenCalledWith({
			note: "Please add this catalog entry.",
			ogTitle: "Vector Search",
			userId: "request-user",
			status: "pending",
			url: "https://vectors.example.test",
			urlKey: "vectors.example.test",
			draft: {
				kind: "tool",
				name: "Vector Search",
				tagline: "",
				description: "",
				homepageUrl: "https://vectors.example.test",
				categories: [],
				tags: [],
				pricing: "unknown",
			},
			draftSource: "request",
		});
	});

	it("answers 429 without inserting once the request budget is spent", async () => {
		budget.spend();
		const response = await toolRequests.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ url: "https://vectors.example.test" }),
		});

		expect(response.status).toBe(429);
		expect(createRequest).not.toHaveBeenCalled();
	});

	it("requires authentication and rejects oversized notes before inserting", async () => {
		stubs.currentUser = null;
		const unauthorized = await toolRequests.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ url: "https://vectors.example.test" }),
		});
		expect(unauthorized.status).toBe(401);

		stubs.currentUser = { id: "request-user", email: "request@example.test" };
		const invalid = await toolRequests.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({
				note: "x".repeat(1001),
				url: "https://vectors.example.test",
			}),
		});

		expect(invalid.status).toBe(400);
		expect(createRequest).not.toHaveBeenCalled();
	});

	it("allows only admins to bulk review incoming requests", async () => {
		stubs.currentRole = "user";
		const denied = await toolRequests.request("/admin/bulk-reviewed", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ ids: ["request-1", "request-2"] }),
		});
		expect(denied.status).toBe(403);
		expect(updateRequests).not.toHaveBeenCalled();

		stubs.currentRole = "admin";
		stubs.currentUser = {
			id: "admin-user",
			email: "admin@example.test",
			role: "admin",
		};
		const accepted = await toolRequests.request("/admin/bulk-reviewed", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ ids: ["request-1", "request-2"] }),
		});

		expect(accepted.status).toBe(200);
		expect(updateRequests).toHaveBeenCalledWith(
			{
				_id: { $in: ["request-1", "request-2"] },
				// An approved or rejected request keeps its decision.
				status: { $in: ["pending", "reviewed"] },
			},
			{ $set: { status: "reviewed" } }
		);

		// The same for one request: when none was waiting, it says so.
		const decided = await toolRequests.request(
			`/admin/${REQUEST_ID}/reviewed`,
			{ method: "POST" }
		);
		expect(decided.status).toBe(409);
		expect(updateRequest).toHaveBeenCalledWith(
			{ _id: REQUEST_ID, status: { $in: ["pending", "reviewed"] } },
			{ $set: { status: "reviewed" } }
		);
	});
});

const REQUEST_ID = "64b7f0c2a1d3e4f5a6b7c8d9";

function fastTrack(id: string, body?: unknown): Response | Promise<Response> {
	return toolRequests.request(`/${id}/fast-track`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: body === undefined ? undefined : jsonBody(body),
	});
}

describe("fast-track review checkout", () => {
	it("returns the checkout URL for the signed-in user and that request", async () => {
		const response = await fastTrack(REQUEST_ID);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			url: "https://checkout.example.test/fast-track",
		});
		expect(createFastTrackCheckout).toHaveBeenCalledTimes(1);
		expect(createFastTrackCheckout).toHaveBeenCalledWith(
			"request-user",
			REQUEST_ID
		);
	});

	it("takes nothing from the request body: no user, product, price or priority flag", async () => {
		const response = await fastTrack(REQUEST_ID, {
			userId: "someone-else",
			toolRequestId: "64b7f0c2a1d3e4f5a6b7c8da",
			productId: "cheaper-product",
			price: 1,
			priority: true,
			priorityPaidAt: "2026-01-01T00:00:00.000Z",
			metadata: { type: "project-pack" },
		});

		expect(response.status).toBe(200);
		expect(createFastTrackCheckout).toHaveBeenCalledWith(
			"request-user",
			REQUEST_ID
		);
		// The route itself writes nothing; only the paid webhook sets priority.
		expect(updateRequests).not.toHaveBeenCalled();
		expect(createRequest).not.toHaveBeenCalled();
	});

	it("needs a signed-in user", async () => {
		stubs.currentUser = null;
		const response = await fastTrack(REQUEST_ID);

		expect(response.status).toBe(401);
		expect(createFastTrackCheckout).not.toHaveBeenCalled();
	});

	it("answers 404 for a request of another user, a missing one and a malformed id alike", async () => {
		createFastTrackCheckout.mockImplementation(() =>
			Promise.reject(new FastTrackRefusedError("not_found"))
		);
		const foreign = await fastTrack(REQUEST_ID);
		const malformed = await fastTrack("not-an-id");
		const admin = await fastTrack("admin");

		for (const response of [foreign, malformed, admin]) {
			expect(response.status).toBe(404);
			expect(await response.json()).toEqual({
				error: "Tool request not found",
			});
		}
		// A malformed id never reaches the payment layer.
		expect(createFastTrackCheckout).toHaveBeenCalledTimes(1);
	});

	it("answers like an unknown route when fast-track is off, before anything else", async () => {
		stubs.fastTrackIsConfigured = false;
		const unknown = await toolRequests.request(`/${REQUEST_ID}/no-such-route`, {
			method: "POST",
		});
		const expected = { status: unknown.status, body: await unknown.text() };
		expect(expected.status).toBe(404);

		const signedIn = await fastTrack(REQUEST_ID);
		stubs.currentUser = null;
		const signedOut = await fastTrack(REQUEST_ID);
		for (const response of [signedIn, signedOut]) {
			const body = await response.text();
			expect({ status: response.status, body }).toEqual(expected);
			expect(body).not.toContain("not available");
			expect(body).not.toContain("POLAR");
		}
		expect(createFastTrackCheckout).not.toHaveBeenCalled();
		// No rate budget is spent on a feature that is off.
		expect(budget.reserveBudget).not.toHaveBeenCalled();
	});

	it("answers like an unknown route when the product goes away during the checkout", async () => {
		createFastTrackCheckout.mockImplementation(() =>
			Promise.reject(new CheckoutNotConfiguredError("POLAR_ACCESS_TOKEN"))
		);
		const late = await fastTrack(REQUEST_ID);
		const body = await late.text();

		expect(late.status).toBe(404);
		expect(body).not.toContain("not available");
		expect(body).not.toContain("POLAR");
	});

	it("answers 409 for a request that is already fast-tracked or already reviewed", async () => {
		createFastTrackCheckout.mockImplementation(() =>
			Promise.reject(new FastTrackRefusedError("already_fast_tracked"))
		);
		const paid = await fastTrack(REQUEST_ID);
		expect(paid.status).toBe(409);
		expect(await paid.json()).toEqual({
			error: "This request is already fast-tracked.",
			reason: "already_fast_tracked",
		});

		createFastTrackCheckout.mockImplementation(() =>
			Promise.reject(new FastTrackRefusedError("already_reviewed"))
		);
		const reviewed = await fastTrack(REQUEST_ID);
		expect(reviewed.status).toBe(409);
		expect(await reviewed.json()).toEqual({
			error: "This request has already been reviewed.",
			reason: "already_reviewed",
		});
	});

	it("answers 429 without starting a checkout once the checkout budget is spent", async () => {
		budget.spend();
		const response = await fastTrack(REQUEST_ID);

		expect(response.status).toBe(429);
		expect(createFastTrackCheckout).not.toHaveBeenCalled();
	});

	it("does not pass a provider error text on to the caller", async () => {
		createFastTrackCheckout.mockImplementation(() =>
			Promise.reject(new Error("Polar said: token polar_oat_secret is invalid"))
		);
		const response = await fastTrack(REQUEST_ID);

		expect(response.status).toBe(502);
		expect(await response.json()).toEqual({ error: "Checkout failed" });
	});
});

describe("tool requests of the caller", () => {
	it("returns the id of a new request so its owner can fast-track it", async () => {
		createRequest.mockImplementationOnce((value: Record<string, unknown>) => ({
			...value,
			_id: { toString: () => REQUEST_ID },
		}));
		const response = await toolRequests.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({
				url: "https://vectors.example.test",
				priority: true,
				priorityPaidAt: "2026-01-01T00:00:00.000Z",
			}),
		});

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual({ ok: true, id: REQUEST_ID });
		// A priority flag in the body is dropped.
		expect(createRequest).toHaveBeenCalledWith(
			expect.not.objectContaining({ priority: expect.anything() })
		);
		expect(createRequest.mock.calls[0]?.[0]).toMatchObject({
			userId: "request-user",
			status: "pending",
			url: "https://vectors.example.test",
		});
		// The AI check of the new request starts in the background.
		expect(scheduleReview).toHaveBeenCalledWith(REQUEST_ID);
	});

	it("answers 400, not a server error, for a URL that is not a web address", async () => {
		for (const url of ["not a url", "javascript:alert(1)", "ftp://x.test/a"]) {
			const response = await toolRequests.request("/", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: jsonBody({ url }),
			});

			expect(response.status).toBe(400);
		}
		expect(createRequest).not.toHaveBeenCalled();
	});

	it("lists only the caller's own requests with the fields a client needs", async () => {
		stubs.storedRequests = () => [
			{ _id: REQUEST_ID, url: "https://vectors.example.test", priority: true },
		];
		const response = await toolRequests.request("/mine");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual([
			{ _id: REQUEST_ID, url: "https://vectors.example.test", priority: true },
		]);
		expect(finds).toEqual([
			{
				filter: { userId: "request-user" },
				select:
					"url name kind ogTitle status priority priorityPaidAt createdAt decidedAt decisionSeenAt entry rejectionReason",
				sort: { createdAt: -1 },
				limit: 100,
			},
		]);

		stubs.currentUser = null;
		expect((await toolRequests.request("/mine")).status).toBe(401);
	});

	it("counts the answers the caller has not seen, and only theirs", async () => {
		const response = await toolRequests.request("/mine/new");

		expect(await response.json()).toEqual({ decided: 1, total: 3 });
		expect(countRequests.mock.calls).toEqual([
			[
				{
					decisionSeenAt: null,
					status: { $in: ["approved", "rejected"] },
					userId: "request-user",
				},
			],
			[{ userId: "request-user" }],
		]);

		stubs.currentUser = null;
		expect((await toolRequests.request("/mine/new")).status).toBe(401);
	});

	it("marks only the caller's own answers as seen", async () => {
		const seen = (ids: string[]) =>
			toolRequests.request("/mine/seen", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: jsonBody({ ids }),
			});

		expect((await seen([REQUEST_ID])).status).toBe(200);
		expect(updateRequests.mock.calls[0]).toEqual([
			{
				_id: { $in: [REQUEST_ID] },
				decisionSeenAt: null,
				status: { $in: ["approved", "rejected"] },
				userId: "request-user",
			},
			{ $set: { decisionSeenAt: expect.any(Date) } },
		]);
		expect((await seen(["nope"])).status).toBe(400);
		expect((await seen([])).status).toBe(400);

		stubs.currentUser = null;
		expect((await seen([REQUEST_ID])).status).toBe(401);
		expect(updateRequests).toHaveBeenCalledTimes(1);
	});
});

describe("admin review queue", () => {
	it("is for admins only", async () => {
		const denied = await toolRequests.request("/admin");

		expect(denied.status).toBe(403);
		expect(findRequests).not.toHaveBeenCalled();
	});

	it("returns waiting fast-track requests first, then the rest, never mixed", async () => {
		stubs.currentRole = "admin";
		stubs.currentUser = {
			id: "admin-user",
			email: "admin@example.test",
			role: "admin",
		};
		const waiting = [
			{ _id: "paid-first", priority: true, status: "pending" },
			{ _id: "paid-second", priority: true, status: "pending" },
		];
		const others = [
			{ _id: "newest", status: "pending" },
			{ _id: "reviewed-fast-track", priority: true, status: "reviewed" },
			{ _id: "oldest", status: "pending", priority: false },
		];
		stubs.storedRequests = (filter) => ("$nor" in filter ? others : waiting);

		const response = await toolRequests.request("/admin");

		expect(response.status).toBe(200);
		expect(
			((await response.json()) as { _id: string }[]).map((row) => row._id)
		).toEqual([
			"paid-first",
			"paid-second",
			"newest",
			"reviewed-fast-track",
			"oldest",
		]);
		expect(finds).toEqual([
			{
				filter: { priority: true, status: "pending" },
				sort: { priorityPaidAt: 1 },
				limit: 500,
			},
			{
				filter: { $nor: [{ priority: true, status: "pending" }] },
				sort: { createdAt: -1 },
				limit: 498,
			},
		]);
	});
});
