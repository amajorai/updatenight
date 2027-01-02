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
	// Listed directory entries the duplicate check sees.
	listedEntries: [] as Record<string, unknown>[],
	// The stored requests that wait, for the duplicate check.
	waitingRequests: [] as {
		url: string;
		urlKey: string;
		userId: string;
	}[],
	// The request the admin queue routes load by id.
	storedRequest: null as Record<string, unknown> | null,
	// What a conditional decision update matches (null: someone else won).
	claimResult: {} as Record<string, unknown> | null,
	users: [] as Record<string, unknown>[],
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
export const countRequests = mock((filter: Record<string, unknown>) =>
	Promise.resolve("status" in filter ? 1 : 3)
);
export const tellRequester = mock(
	(_answer: Record<string, unknown>) => undefined
);
const deleteRequests = mock((filter: Record<string, unknown>) => ({
	filter,
}));
type RecordedFind = QueryLog & { filter: Record<string, unknown> };
export const finds: RecordedFind[] = [];
export const findRequests = mock((filter: Record<string, unknown>) => {
	const keys = (filter.urlKey as { $in: string[] } | undefined)?.$in;
	if (keys) {
		return fakeQuery(() =>
			stubs.waitingRequests.filter((row) => keys.includes(row.urlKey))
		);
	}
	const query: RecordedFind = { filter };
	finds.push(query);
	return fakeQuery(() => stubs.storedRequests(filter), query);
});
export const entryFinds: RecordedFind[] = [];
export const findEntries = mock((filter: Record<string, unknown>) => {
	const query: RecordedFind = { filter };
	entryFinds.push(query);
	return fakeQuery(() => stubs.listedEntries, query);
});
export const findRequestById = mock((_id: string) =>
	fakeQuery(() => stubs.storedRequest)
);
export const updateRequest = mock(
	(_filter: Record<string, unknown>, _update: Record<string, unknown>) =>
		Promise.resolve({})
);
export const claimRequest = mock(
	(_filter: Record<string, unknown>, _update: Record<string, unknown>) =>
		Promise.resolve(stubs.claimResult)
);
export const createEntry = mock((value: Record<string, unknown>) =>
	Promise.resolve({ ...value, _id: "64b7f0c2a1d3e4f5a6b7c8e0" })
);
export const findEntry = mock((_filter: Record<string, unknown>) =>
	fakeQuery(() => null as Record<string, unknown> | null)
);
export const updateEntry = mock(
	(_filter: Record<string, unknown>, _update: Record<string, unknown>) =>
		Promise.resolve({})
);
export const audits: Record<string, unknown>[] = [];
const createAudit = mock((value: Record<string, unknown>) => {
	audits.push(value);
	return Promise.resolve(value);
});
export const findUsers = mock((_filter: Record<string, unknown>) =>
	fakeQuery(() => stubs.users)
);
export const indexPublishedEntry = mock((_id: string) => Promise.resolve());
export const scheduleReview = mock((_id: string) => undefined);
export const reviewNow = mock((_id: string) => Promise.resolve("done"));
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
	AuditLog: { create: createAudit },
	connectMongo: budget.connectMongo,
	Entry: {
		create: createEntry,
		find: findEntries,
		findOne: findEntry,
		updateOne: updateEntry,
	},
	ToolRequest: {
		countDocuments: countRequests,
		create: createRequest,
		deleteMany: deleteRequests,
		find: findRequests,
		findById: findRequestById,
		findOneAndUpdate: claimRequest,
		updateMany: updateRequests,
		updateOne: updateRequest,
	},
	User: { find: findUsers },
	View: { collection: { createIndex: budget.createIndex } },
}));
mock.module("../lib/alerts/request-alert.ts", () => ({ tellRequester }));
mock.module("../lib/entry-index.ts", () => ({ indexPublishedEntry }));
mock.module("../lib/tool-request-review-run.ts", () => ({
	reviewNow,
	scheduleReview,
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
	stubs.listedEntries = [];
	stubs.waitingRequests = [];
	stubs.storedRequest = null;
	stubs.claimResult = {};
	stubs.users = [];
	entryFinds.length = 0;
	audits.length = 0;
	for (const fn of [
		countRequests,
		tellRequester,
		findEntries,
		findRequestById,
		updateRequest,
		claimRequest,
		createEntry,
		findEntry,
		updateEntry,
		createAudit,
		findUsers,
		indexPublishedEntry,
		scheduleReview,
		reviewNow,
	]) {
		fn.mockClear();
	}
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
