import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import type { Context, Next } from "hono";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

let signedInUser: AppEnv["Variables"]["user"] = {
	id: "chat-user",
	email: "chat@example.test",
	name: "Chat User",
};
let quotaAllowed = true;
let catalogRows: Record<string, unknown>[] = [
	{
		_id: { toString: () => "entry-1" },
		name: "Vector Atlas",
		tagline: "A vector database for AI applications.",
		kind: "tool",
		slug: "vector-atlas",
	},
];
let sortArgument: Record<string, number> | undefined;
let limitArgument: number | undefined;

const getUserTier = mock((_userId: string) => "free");
const getOrCreatePersonalOrg = mock(
	(_userId: string, _name: string | null, _email: string) => "personal-org-1"
);
const checkAndConsumeQuota = mock(
	(_organizationId: string, _tier: string, _kind: string) => quotaAllowed
);
const chatWithCatalog = mock((_query: string, _entries: unknown[]) => ({
	answer: "Vector Atlas is a catalog option.",
	citations: [{ entryId: "entry-1", kind: "tool", slug: "vector-atlas" }],
}));
const connectMongo = mock(() => undefined);
const entryQuery = {
	sort(value: Record<string, number>) {
		sortArgument = value;
		return entryQuery;
	},
	limit(value: number) {
		limitArgument = value;
		return entryQuery;
	},
	lean() {
		return catalogRows;
	},
};
const findEntries = mock(
	(_filter: Record<string, unknown>, _projection?: Record<string, number>) =>
		entryQuery
);

mock.module("../lib/quota.ts", () => ({
	checkAndConsumeQuota,
	getOrCreatePersonalOrg,
	getUserTier,
}));
mock.module("@updatenight/ai", () => ({ chatWithCatalog }));
mock.module("@updatenight/db", () => ({
	connectMongo,
	Entry: { find: findEntries },
}));

const { chat } = await import("./chat.ts");
const app = new Hono<AppEnv>();
app.use("*", async (context: Context<AppEnv>, next: Next) => {
	if (!signedInUser) {
		return context.json({ error: "Unauthorized" }, 401);
	}
	context.set("user", signedInUser);
	await next();
});
app.route("/chat", chat);

beforeEach(() => {
	signedInUser = {
		id: "chat-user",
		email: "chat@example.test",
		name: "Chat User",
	};
	quotaAllowed = true;
	catalogRows = [
		{
			_id: { toString: () => "entry-1" },
			name: "Vector Atlas",
			tagline: "A vector database for AI applications.",
			kind: "tool",
			slug: "vector-atlas",
		},
	];
	sortArgument = undefined;
	limitArgument = undefined;
	getUserTier.mockClear();
	getOrCreatePersonalOrg.mockClear();
	checkAndConsumeQuota.mockClear();
	chatWithCatalog.mockClear();
	connectMongo.mockClear();
	findEntries.mockClear();
});

afterEach(() => {
	mock.clearAllMocks();
});

function requestChat(body: unknown): Response | Promise<Response> {
	return app.request("/chat", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("catalog chat API route", () => {
	it("requires a session before checking quota or querying the catalog", async () => {
		signedInUser = null;
		const response = await requestChat({ query: "Find vector databases" });

		expect(response.status).toBe(401);
		expect(getUserTier).not.toHaveBeenCalled();
		expect(findEntries).not.toHaveBeenCalled();
		expect(chatWithCatalog).not.toHaveBeenCalled();
	});

	it("rejects empty and overlong questions before consuming chat quota", async () => {
		const empty = await requestChat({ query: "" });
		const tooLong = await requestChat({ query: "x".repeat(2001) });

		expect(empty.status).toBe(400);
		expect(tooLong.status).toBe(400);
		expect(checkAndConsumeQuota).not.toHaveBeenCalled();
		expect(chatWithCatalog).not.toHaveBeenCalled();
	});

	it("returns the quota response without calling the assistant", async () => {
		quotaAllowed = false;
		const response = await requestChat({ query: "Find vector databases" });

		expect(response.status).toBe(429);
		expect(await response.json()).toEqual({
			error: "quota_exceeded",
			blurred: true,
		});
		expect(checkAndConsumeQuota).toHaveBeenCalledWith(
			"personal-org-1",
			"free",
			"chat"
		);
		expect(findEntries).not.toHaveBeenCalled();
		expect(chatWithCatalog).not.toHaveBeenCalled();
	});

	it("filters selected context to published entries and returns citations", async () => {
		const response = await requestChat({
			query: "Find vector databases",
			entryIds: ["entry-1", "draft-entry"],
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			answer: "Vector Atlas is a catalog option.",
			citations: [{ entryId: "entry-1", kind: "tool", slug: "vector-atlas" }],
		});
		expect(connectMongo).toHaveBeenCalledTimes(1);
		expect(findEntries).toHaveBeenCalledWith(
			{ _id: { $in: ["entry-1", "draft-entry"] }, status: "published" },
			{ _id: 1, name: 1, tagline: 1, kind: 1, slug: 1 }
		);
		expect(chatWithCatalog).toHaveBeenCalledWith("Find vector databases", [
			{
				_id: "entry-1",
				name: "Vector Atlas",
				tagline: "A vector database for AI applications.",
				kind: "tool",
				slug: "vector-atlas",
			},
		]);
	});

	it("uses a bounded recent catalog context when no entry IDs were selected", async () => {
		const response = await requestChat({ query: "Summarize recent tools" });

		expect(response.status).toBe(200);
		expect(findEntries).toHaveBeenCalledWith(
			{ status: "published" },
			{ _id: 1, name: 1, tagline: 1, kind: 1, slug: 1 }
		);
		expect(sortArgument).toEqual({ publishedAt: -1 });
		expect(limitArgument).toBe(100);
		expect(chatWithCatalog).toHaveBeenCalledTimes(1);
	});
});

describe("catalog chat origin check behind a TLS proxy", () => {
	const previousApiUrl = process.env.BETTER_AUTH_URL;

	beforeEach(() => {
		process.env.BETTER_AUTH_URL = "https://api.updatenight.test";
	});

	afterEach(() => {
		if (previousApiUrl === undefined) {
			delete process.env.BETTER_AUTH_URL;
		} else {
			process.env.BETTER_AUTH_URL = previousApiUrl;
		}
	});

	function cookieChat(origin?: string): Response | Promise<Response> {
		const headers = new Headers({
			"Content-Type": "application/json",
			cookie: "session=x",
		});
		if (origin !== undefined) {
			headers.set("origin", origin);
		}
		// Bun reports plain http for the request URL behind the proxy.
		return app.request("http://api.updatenight.test/chat", {
			method: "POST",
			headers,
			body: JSON.stringify({ query: "Find vector databases" }),
		});
	}

	it("accepts the public https API origin", async () => {
		const response = await cookieChat("https://api.updatenight.test");

		expect(response.status).toBe(200);
		expect(chatWithCatalog).toHaveBeenCalledTimes(1);
	});

	it("refuses look-alike, opaque and missing origins before any quota work", async () => {
		for (const origin of [
			"https://api.updatenight.test.evil.test",
			"https://evil.test/?https://api.updatenight.test",
			"null",
			undefined,
		]) {
			const response = await cookieChat(origin);
			expect(response.status).toBe(403);
		}
		expect(checkAndConsumeQuota).not.toHaveBeenCalled();
		expect(chatWithCatalog).not.toHaveBeenCalled();
	});
});
