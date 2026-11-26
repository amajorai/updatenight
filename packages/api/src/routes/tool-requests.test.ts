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
const findRequests = mock(() => ({
	sort: () => ({
		limit: () => ({ lean: async () => [] }),
	}),
}));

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
