import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import type { Context, Next } from "hono";
import type { AppEnv } from "../types.ts";

const originalFetch = globalThis.fetch;
const metadataHtml = `
	<meta content="Vector Search &amp; Tools" property="og:title">
	<meta property="og:description" content="Useful tools">
	<meta property="og:image" content="https://cdn.example.test/preview.png">
`;
let currentUser: AppEnv["Variables"]["user"] = {
	id: "request-user",
	email: "request@example.test",
	role: "user",
};
let currentRole = "user";
const nativeFetch = Object.assign(
	mock((..._args: Parameters<typeof fetch>) =>
		Promise.resolve(new Response(metadataHtml, { status: 200 }))
	),
	{ preconnect: originalFetch.preconnect }
);
const fetchPreview = mock((value: string) => {
	if (value.includes("private.example.test")) {
		return Promise.reject(new Error("Preview destination is not public"));
	}
	return Promise.resolve(metadataHtml);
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
const createRequest = mock((value: Record<string, unknown>) => value);
const updateRequests = mock(
	(filter: Record<string, unknown>, update: Record<string, unknown>) => ({
		filter,
		update,
	})
);
const deleteRequests = mock((filter: Record<string, unknown>) => ({
	filter,
}));
// Stands in for the stored requests: every find is recorded with its
// filter, selection, sort and limit, and answers from `storedRequests`.
let storedRequests: (filter: Record<string, unknown>) => unknown[] = () => [];
const finds: Record<string, unknown>[] = [];
const findRequests = mock((filter: Record<string, unknown>) => {
	const query: Record<string, unknown> = { filter };
	finds.push(query);
	const chain = {
		select: (fields: string) => {
			query.select = fields;
			return chain;
		},
		sort: (order: unknown) => {
			query.sort = order;
			return chain;
		},
		limit: (count: number) => {
			query.limit = count;
			return chain;
		},
		lean: async () => storedRequests(filter),
	};
	return chain;
});
class CheckoutNotConfiguredError extends Error {}
class FastTrackRefusedError extends Error {
	readonly reason: string;
	constructor(reason: string) {
		super("Fast-track review cannot be bought for this request.");
		this.reason = reason;
	}
}
let fastTrackIsConfigured = true;
const createFastTrackCheckout = mock(
	async (_userId: string, _toolRequestId: string) => ({
		url: "https://checkout.example.test/fast-track",
	})
);

mock.module("../middleware/guards.ts", () => ({
	requireUserMiddleware: () => async (context: Context<AppEnv>, next: Next) => {
		if (!currentUser) {
			return context.json({ error: "Unauthorized" }, 401);
		}
		context.set("user", currentUser);
		await next();
	},
	requireRoleMiddleware:
		(role: string) => async (context: Context<AppEnv>, next: Next) => {
			if (!currentUser) {
				return context.json({ error: "Unauthorized" }, 401);
			}
			if (role === "admin" && currentRole !== "admin") {
				return context.json({ error: "Forbidden" }, 403);
			}
			await next();
		},
}));
const preview = await import("@updatenight/api/preview");
mock.module("@updatenight/api/preview", () => ({ ...preview, fetchPreview }));
mock.module("@updatenight/payments", () => ({
	CheckoutNotConfiguredError,
	createFastTrackCheckout,
	FastTrackRefusedError,
	fastTrackConfigured: () => fastTrackIsConfigured,
}));
mock.module("@updatenight/db", () => ({
	connectMongo,
	ToolRequest: {
		create: createRequest,
		deleteMany: deleteRequests,
		find: findRequests,
		updateMany: updateRequests,
	},
	View: { collection: { createIndex } },
}));

const { toolRequests } = await import("./tool-requests.ts");

beforeEach(() => {
	globalThis.fetch = nativeFetch;
	currentRole = "user";
	currentUser = {
		id: "request-user",
		email: "request@example.test",
		role: currentRole,
	};
	nativeFetch.mockClear();
	fetchPreview.mockClear();
	reserveBudget.mockClear();
	reserveBudget.mockImplementation(async () => ({
		modifiedCount: 1,
		upsertedCount: 0,
	}));
	createRequest.mockClear();
	updateRequests.mockClear();
	deleteRequests.mockClear();
	findRequests.mockClear();
	finds.length = 0;
	storedRequests = () => [];
	fastTrackIsConfigured = true;
	createFastTrackCheckout.mockClear();
	createFastTrackCheckout.mockImplementation(async () => ({
		url: "https://checkout.example.test/fast-track",
	}));
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	mock.clearAllMocks();
});

function jsonBody(value: unknown): string {
	return JSON.stringify(value);
}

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
		});
	});

	it("answers 429 without inserting once the request budget is spent", async () => {
		reserveBudget.mockImplementation(async () => ({
			modifiedCount: 0,
			upsertedCount: 0,
		}));
		const response = await toolRequests.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ url: "https://vectors.example.test" }),
		});

		expect(response.status).toBe(429);
		expect(createRequest).not.toHaveBeenCalled();
	});

	it("requires authentication and rejects oversized notes before inserting", async () => {
		currentUser = null;
		const unauthorized = await toolRequests.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ url: "https://vectors.example.test" }),
		});
		expect(unauthorized.status).toBe(401);

		currentUser = { id: "request-user", email: "request@example.test" };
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
		currentRole = "user";
		const denied = await toolRequests.request("/admin/bulk-reviewed", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ ids: ["request-1", "request-2"] }),
		});
		expect(denied.status).toBe(403);
		expect(updateRequests).not.toHaveBeenCalled();

		currentRole = "admin";
		currentUser = {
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
			{ _id: { $in: ["request-1", "request-2"] } },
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
		currentUser = null;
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

	it("answers 503 with a clear message when the product is not configured, before anything else", async () => {
		fastTrackIsConfigured = false;
		const response = await fastTrack(REQUEST_ID);
		const body = (await response.json()) as Record<string, unknown>;

		expect(response.status).toBe(503);
		expect(body).toEqual({
			error: "Fast-track review is not available yet.",
			reason: "not_configured",
		});
		expect(JSON.stringify(body)).not.toContain("POLAR");
		expect(createFastTrackCheckout).not.toHaveBeenCalled();
		// No rate budget is spent on a feature that is off.
		expect(reserveBudget).not.toHaveBeenCalled();

		fastTrackIsConfigured = true;
		createFastTrackCheckout.mockImplementation(() =>
			Promise.reject(new CheckoutNotConfiguredError("POLAR_ACCESS_TOKEN"))
		);
		const late = await fastTrack(REQUEST_ID);
		expect(late.status).toBe(503);
		expect(JSON.stringify(await late.json())).not.toContain("POLAR");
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
		reserveBudget.mockImplementation(async () => ({
			modifiedCount: 0,
			upsertedCount: 0,
		}));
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
		expect(createRequest).toHaveBeenCalledWith({
			userId: "request-user",
			status: "pending",
			url: "https://vectors.example.test",
		});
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
		storedRequests = () => [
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
				select: "url ogTitle status priority priorityPaidAt createdAt",
				sort: { createdAt: -1 },
				limit: 100,
			},
		]);

		currentUser = null;
		expect((await toolRequests.request("/mine")).status).toBe(401);
	});
});

describe("admin review queue", () => {
	it("is for admins only", async () => {
		const denied = await toolRequests.request("/admin");

		expect(denied.status).toBe(403);
		expect(findRequests).not.toHaveBeenCalled();
	});

	it("returns waiting fast-track requests first, then the rest, never mixed", async () => {
		currentRole = "admin";
		currentUser = {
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
		storedRequests = (filter) => ("$nor" in filter ? others : waiting);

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
