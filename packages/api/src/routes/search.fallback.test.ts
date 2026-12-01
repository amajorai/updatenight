import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
	spyOn,
} from "bun:test";
import { ANON_QUOTAS } from "@updatenight/config";
import {
	accountSearch,
	authenticatedSearchApi,
	budgets,
	consumeQuota,
	countsStartingWith,
	entry,
	find,
	findCalls,
	hasEntryVectors,
	type LimitBody,
	resetSearchFixtures,
	restore,
	restoreSearchFixtures,
	type SearchAnswer,
	search,
	semanticSearch,
	stubs,
	visitorSearch,
	withoutProvider,
} from "./search.fixtures.ts";

beforeEach(resetSearchFixtures);
afterEach(restoreSearchFixtures);

describe("keyword search when the vector store has no vectors", () => {
	beforeEach(() => {
		stubs.textRows = [{ ...entry, score: 2 }];
	});

	it("answers by keyword and charges nothing", async () => {
		hasEntryVectors.mockImplementation(() => Promise.resolve(false));
		const visitor = await visitorSearch();
		const account = await accountSearch();

		for (const response of [visitor, account]) {
			expect(response.status).toBe(200);
			expect(((await response.json()) as SearchAnswer).mode).toBe("keyword");
		}
		expect(semanticSearch).not.toHaveBeenCalled();
		expect(consumeQuota).not.toHaveBeenCalled();
		expect(countsStartingWith("search:")).toEqual([]);
		// The store is asked once, not for each request.
		expect(hasEntryVectors).toHaveBeenCalledTimes(1);
	});

	it("answers by keyword when the vector store cannot be reached", async () => {
		const errorLog = spyOn(console, "error").mockImplementation(
			() => undefined
		);
		hasEntryVectors.mockImplementation(() =>
			Promise.reject(new Error("connect ECONNREFUSED"))
		);
		const response = await visitorSearch();
		errorLog.mockRestore();

		expect(response.status).toBe(200);
		expect(((await response.json()) as SearchAnswer).mode).toBe("keyword");
		expect(semanticSearch).not.toHaveBeenCalled();
	});
});

describe("keyword fallback when the semantic call fails", () => {
	beforeEach(() => {
		stubs.textRows = [{ ...entry, score: 4 }];
	});

	it("answers by keyword and logs the failure once, without the query", async () => {
		// Past the minute of any failure an earlier test logged.
		setSystemTime(new Date(Date.now() + 5 * 60_000));
		const errorLog = spyOn(console, "error").mockImplementation(
			() => undefined
		);
		semanticSearch.mockImplementation(() =>
			Promise.reject(
				new Error('provider rejected the input "my private project idea"')
			)
		);
		const responses = [
			await visitorSearch("203.0.113.7", "my private project idea"),
			await accountSearch({ q: "my private project idea" }),
			await visitorSearch("203.0.113.8", "my private project idea"),
		];
		const lines = errorLog.mock.calls.map((call) => call.join(" "));
		errorLog.mockRestore();

		for (const response of responses) {
			const data = (await response.json()) as SearchAnswer;

			expect(response.status).toBe(200);
			expect(data.mode).toBe("keyword");
			expect(data.items).toHaveLength(1);
			expect(data.blurred).toBe(false);
		}
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain("semantic search failed");
		expect(lines.join("\n").toLowerCase()).not.toContain("private");
	});

	it("returns only published entries in the fallback", async () => {
		semanticSearch.mockImplementation(() =>
			Promise.reject(new Error("provider is down"))
		);
		await visitorSearch("203.0.113.7", "pixel", { kind: "tool" });

		expect(findCalls).toHaveLength(1);
		expect(findCalls[0]?.filter).toEqual({
			$text: { $search: "pixel" },
			kind: "tool",
			status: "published",
		});
	});

	it("keeps the semantic limits in front of the fallback", async () => {
		semanticSearch.mockImplementation(() =>
			Promise.reject(new Error("provider is down"))
		);
		for (let i = 0; i < ANON_QUOTAS.searchPerHourPerIp; i++) {
			expect((await visitorSearch()).status).toBe(200);
		}
		find.mockClear();

		const response = await visitorSearch();

		expect(response.status).toBe(429);
		expect(((await response.json()) as LimitBody).reason).toBe(
			"anonymous_limit"
		);
		expect(find).not.toHaveBeenCalled();
		// The fallback is admitted by the semantic limit, not by a second one.
		expect(countsStartingWith("keyword-search:")).toEqual([]);
	});

	it("still answers 429, not keyword results, when the visitor budget is used up", async () => {
		budgets.setGlobalCount("search", ANON_QUOTAS.uncachedEmbeddingsPerDay);
		const response = await visitorSearch("203.0.113.50", "never seen");

		expect(response.status).toBe(429);
		expect(((await response.json()) as LimitBody).reason).toBe("global_budget");
		expect(find).not.toHaveBeenCalled();
	});
});

describe("search origin check behind a TLS proxy", () => {
	const previousApiUrl = process.env.BETTER_AUTH_URL;

	beforeEach(() => {
		process.env.BETTER_AUTH_URL = "https://api.updatenight.test";
	});

	afterEach(() => {
		restore("BETTER_AUTH_URL", previousApiUrl);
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
		expect(consumeQuota).not.toHaveBeenCalled();
		expect(semanticSearch).not.toHaveBeenCalled();
	});

	it("refuses a visitor with a cookie from an untrusted origin before any budget is spent", async () => {
		const response = await search.request("http://api.updatenight.test/", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				cookie: "anything=1",
				origin: "https://evil.test",
			},
			body: JSON.stringify({ q: "pixel art" }),
		});

		expect(response.status).toBe(403);
		expect(budgets.counts.size).toBe(0);
	});

	it("refuses an untrusted origin in keyword mode too, before any lookup", async () => {
		withoutProvider();
		stubs.textRows = [{ ...entry, score: 1 }];
		for (const origin of ["https://evil.test", "null", undefined]) {
			const response = await cookieSearch(origin);

			expect(response.status).toBe(403);
			expect(await response.json()).toEqual({ error: "Forbidden origin" });
		}
		expect(find).not.toHaveBeenCalled();
		expect(hasEntryVectors).not.toHaveBeenCalled();
		expect(budgets.counts.size).toBe(0);
	});
});
