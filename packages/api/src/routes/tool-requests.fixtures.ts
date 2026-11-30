import { mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import { roleGuards } from "../../test-fixtures/test-app.ts";
import { fakeWriteBudget } from "../../test-fixtures/write-budget.ts";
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
export const budget = fakeWriteBudget();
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
type RecordedFind = QueryLog & { filter: Record<string, unknown> };
export const finds: RecordedFind[] = [];
export const findRequests = mock((filter: Record<string, unknown>) => {
	const query: RecordedFind = { filter };
	finds.push(query);
	return fakeQuery(() => stubs.storedRequests(filter), query);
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

mock.module("../middleware/guards.ts", () =>
	roleGuards(
		() => stubs.currentUser,
		() => stubs.currentRole
	)
);
const preview = await import("@updatenight/api/preview");
mock.module("@updatenight/api/preview", () => ({ ...preview, fetchPreview }));
mock.module("@updatenight/payments", () => ({
	CheckoutNotConfiguredError,
	createFastTrackCheckout,
	FastTrackRefusedError,
	fastTrackConfigured: () => stubs.fastTrackIsConfigured,
}));
mock.module("@updatenight/db", () => ({
	connectMongo: budget.connectMongo,
	ToolRequest: {
		create: createRequest,
		deleteMany: deleteRequests,
		find: findRequests,
		updateMany: updateRequests,
	},
	View: { collection: { createIndex: budget.createIndex } },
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
	budget.reset();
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
