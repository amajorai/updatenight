import { mock } from "bun:test";
import type { Context, Next } from "hono";
import type { AppEnv } from "../types.ts";

// Shared stand-ins of tool-requests.test.ts. The test file registers
// resetToolRequestFixtures and restoreToolRequestFixtures as its hooks.

const originalFetch = globalThis.fetch;
const metadataHtml = `
	<meta content="Vector Search &amp; Tools" property="og:title">
	<meta property="og:description" content="Useful tools">
	<meta property="og:image" content="https://cdn.example.test/preview.png">
`;
// Inputs of the stand-ins that a test may set. resetToolRequestFixtures puts
// them back before each test.
export const stubs = {
	currentUser: {
		id: "request-user",
		email: "request@example.test",
		role: "user",
	} as AppEnv["Variables"]["user"],
	currentRole: "user",
	// Stands in for the stored requests: every find is recorded with its
	// filter, selection, sort and limit, and answers from `storedRequests`.
	storedRequests: (() => []) as (filter: Record<string, unknown>) => unknown[],
	fastTrackIsConfigured: true,
};
export const nativeFetch = Object.assign(
	mock((..._args: Parameters<typeof fetch>) =>
		Promise.resolve(new Response(metadataHtml, { status: 200 }))
	),
	{ preconnect: originalFetch.preconnect }
);
export const fetchPreview = mock((value: string) => {
	if (value.includes("private.example.test")) {
		return Promise.reject(new Error("Preview destination is not public"));
	}
	return Promise.resolve(metadataHtml);
});
// Stands in for the Mongo budget counters behind public write admission.
export const reserveBudget = mock(async () => ({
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
export const createRequest = mock((value: Record<string, unknown>) => value);
export const updateRequests = mock(
	(filter: Record<string, unknown>, update: Record<string, unknown>) => ({
		filter,
		update,
	})
);
const deleteRequests = mock((filter: Record<string, unknown>) => ({
	filter,
}));
export const finds: Record<string, unknown>[] = [];
export const findRequests = mock((filter: Record<string, unknown>) => {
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
		lean: async () => stubs.storedRequests(filter),
	};
	return chain;
});
export class CheckoutNotConfiguredError extends Error {}
export class FastTrackRefusedError extends Error {
	readonly reason: string;
	constructor(reason: string) {
		super("Fast-track review cannot be bought for this request.");
		this.reason = reason;
	}
}
export const createFastTrackCheckout = mock(
	async (_userId: string, _toolRequestId: string) => ({
		url: "https://checkout.example.test/fast-track",
	})
);

mock.module("../middleware/guards.ts", () => ({
	requireUserMiddleware: () => async (context: Context<AppEnv>, next: Next) => {
		if (!stubs.currentUser) {
			return context.json({ error: "Unauthorized" }, 401);
		}
		context.set("user", stubs.currentUser);
		await next();
	},
	requireRoleMiddleware:
		(role: string) => async (context: Context<AppEnv>, next: Next) => {
			if (!stubs.currentUser) {
				return context.json({ error: "Unauthorized" }, 401);
			}
			if (role === "admin" && stubs.currentRole !== "admin") {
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
	fastTrackConfigured: () => stubs.fastTrackIsConfigured,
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

export const { toolRequests } = await import("./tool-requests.ts");

export function resetToolRequestFixtures() {
	globalThis.fetch = nativeFetch;
	stubs.currentRole = "user";
	stubs.currentUser = {
		id: "request-user",
		email: "request@example.test",
		role: stubs.currentRole,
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
	stubs.storedRequests = () => [];
	stubs.fastTrackIsConfigured = true;
	createFastTrackCheckout.mockClear();
	createFastTrackCheckout.mockImplementation(async () => ({
		url: "https://checkout.example.test/fast-track",
	}));
}

export function restoreToolRequestFixtures() {
	globalThis.fetch = originalFetch;
	mock.clearAllMocks();
}

export function jsonBody(value: unknown): string {
	return JSON.stringify(value);
}
