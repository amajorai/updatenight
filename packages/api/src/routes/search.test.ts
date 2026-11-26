import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

const entry = {
	_id: { toString: () => "entry-1" },
	kind: "tool",
	slug: "pixel-editor",
	name: "Pixel Editor",
	tagline: "A tool for pixel art",
	categories: ["Design"],
	tags: ["pixel"],
	pricing: "free",
	status: "published",
	homepageUrl: "https://pixels.example",
};
const componentEntry = {
	...entry,
	_id: { toString: () => "component-1" },
	kind: "component",
	componentLibrarySlug: "shadcn-ui",
	componentSlug: "button",
	componentPreview: { type: "demo", demoId: "button" },
};
let resultEntries: Record<string, unknown>[] = [entry];
const semanticSearch = mock(async () => [{ entryId: "entry-1", score: 0.91 }]);
const getUserTier = mock(async () => "pro");
const getOrCreatePersonalOrg = mock(async () => "org-1");
const checkAndConsumeQuota = mock(async () => true);
const connectMongo = mock(async () => undefined);
const find = mock(() => ({ lean: async () => resultEntries }));

mock.module("../lib/quota.ts", () => ({
	checkAndConsumeQuota,
	getOrCreatePersonalOrg,
	getUserTier,
}));
mock.module("@updatenight/ai", () => ({ semanticSearch }));
mock.module("@updatenight/db", () => ({ connectMongo, Entry: { find } }));

const { search } = await import("./search.ts");

function authenticatedSearchApi() {
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", {
			id: "user-1",
			email: "builder@example.com",
			name: "Builder",
		});
		await next();
	});
	app.route("/api/search", search);
	return app;
}

beforeEach(() => {
	resultEntries = [entry];
	semanticSearch.mockClear();
	getUserTier.mockClear();
	getOrCreatePersonalOrg.mockClear();
	checkAndConsumeQuota.mockClear();
	connectMongo.mockClear();
	find.mockClear();
});

describe("semantic search response contract", () => {
	it("returns the ID and homepage URL needed by the CLI and extension", async () => {
		const response = await authenticatedSearchApi().request("/api/search", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "pixel art", limit: 10 }),
		});
		const data = (await response.json()) as {
			items: Record<string, unknown>[];
		};

		expect(response.status).toBe(200);
		expect(data.items[0]).toMatchObject({
			_id: "entry-1",
			entryId: "entry-1",
			homepageUrl: "https://pixels.example",
		});
		expect(semanticSearch).toHaveBeenCalledWith("pixel art", {
			kind: undefined,
			limit: 10,
		});
	});

	it("returns preview metadata and nested slugs for component results", async () => {
		resultEntries = [componentEntry];
		semanticSearch.mockResolvedValue([{ entryId: "component-1", score: 0.91 }]);
		const response = await authenticatedSearchApi().request("/api/search", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "button" }),
		});
		const data = (await response.json()) as {
			items: Record<string, unknown>[];
		};

		expect(response.status).toBe(200);
		expect(data.items[0]).toMatchObject({
			kind: "component",
			componentLibrarySlug: "shadcn-ui",
			componentSlug: "button",
			componentPreview: { type: "demo", demoId: "button" },
		});
	});

	it("blocks anonymous searches before quota or search work runs", async () => {
		const response = await search.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "pixel art" }),
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ blurred: true, count: 0 });
		expect(semanticSearch).not.toHaveBeenCalled();
		expect(checkAndConsumeQuota).not.toHaveBeenCalled();
	});

	it("blocks exhausted accounts before running semantic search", async () => {
		checkAndConsumeQuota.mockResolvedValueOnce(false);
		const response = await authenticatedSearchApi().request("/api/search", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "pixel art" }),
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ blurred: true, count: 0 });
		expect(semanticSearch).not.toHaveBeenCalled();
	});

	it("rejects a result limit outside the supported range", async () => {
		const response = await authenticatedSearchApi().request("/api/search", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "pixel art", limit: 0 }),
		});

		expect(response.status).toBe(400);
		expect(getUserTier).not.toHaveBeenCalled();
		expect(semanticSearch).not.toHaveBeenCalled();
	});
});

describe("semantic search origin check behind a TLS proxy", () => {
	const previousApiUrl = process.env.BETTER_AUTH_URL;

	beforeEach(() => {
		process.env.BETTER_AUTH_URL = "https://api.updatenight.test";
		semanticSearch.mockResolvedValue([{ entryId: "entry-1", score: 0.91 }]);
	});

	afterEach(() => {
		if (previousApiUrl === undefined) {
			delete process.env.BETTER_AUTH_URL;
		} else {
			process.env.BETTER_AUTH_URL = previousApiUrl;
		}
	});

	function cookieSearch(origin?: string): Response | Promise<Response> {
		const headers = new Headers({
			"Content-Type": "application/json",
			cookie: "session=x",
		});
		if (origin !== undefined) {
			headers.set("origin", origin);
		}
		// Bun reports plain http for the request URL behind the proxy. This is
		// the shape of the server-side search fetch of the web app.
		return authenticatedSearchApi().request(
			"http://api.updatenight.test/api/search",
			{ method: "POST", headers, body: JSON.stringify({ q: "pixel art" }) }
		);
	}

	it("accepts the public https API origin", async () => {
		const response = await cookieSearch("https://api.updatenight.test");
		const data = (await response.json()) as { items?: unknown[] };

		expect(response.status).toBe(200);
		expect(data.items).toHaveLength(1);
	});

	it("refuses look-alike, opaque and missing origins before any quota work", async () => {
		for (const origin of [
			"https://api.updatenight.test.evil.test",
			"https://evil.test/?https://api.updatenight.test",
			"null",
			undefined,
		]) {
			const response = await cookieSearch(origin);
			expect(response.status).toBe(403);
		}
		expect(checkAndConsumeQuota).not.toHaveBeenCalled();
		expect(semanticSearch).not.toHaveBeenCalled();
	});
});
