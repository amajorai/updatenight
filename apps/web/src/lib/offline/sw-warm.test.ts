import { describe, expect, test } from "bun:test";
import {
	type FakeFetch,
	fakeRequest,
	html,
	jsonResponse,
	loadServiceWorker,
	pageResponse,
	TEST_API_ORIGIN,
	TEST_ORIGIN,
} from "./sw-harness";

describe("warm-up", () => {
	test("stores allowed pages and data, skips private and foreign URLs", async () => {
		const loaded = loadServiceWorker({
			api: TEST_API_ORIGIN,
			fetch: (input) => {
				const key = typeof input === "string" ? input : input.url;
				return Promise.resolve(
					key.startsWith(TEST_API_ORIGIN)
						? jsonResponse([])
						: pageResponse(html("Page"))
				);
			},
		});
		const { reply } = await loaded.dispatchMessage({
			type: "un:warm",
			items: [
				{ kind: "page", url: `${TEST_ORIGIN}/library` },
				{ kind: "page", url: `${TEST_ORIGIN}/tools/cursor` },
				{ kind: "data", url: `${TEST_API_ORIGIN}/api/library` },
				{ kind: "page", url: `${TEST_ORIGIN}/admin` },
				{ kind: "page", url: `${TEST_ORIGIN}/account` },
				{ kind: "data", url: `${TEST_API_ORIGIN}/api/auth/get-session` },
				{ kind: "data", url: `${TEST_API_ORIGIN}/api/billing/subscription` },
				{ kind: "page", url: "https://evil.test/tools" },
				{ kind: "data", url: "https://evil.test/api/library" },
				{ kind: "other", url: `${TEST_ORIGIN}/tools` },
				null,
				"text",
			],
		});
		expect(reply).toEqual({ ok: true, result: 3 });
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages).sort()).toEqual([
			`${TEST_ORIGIN}/library`,
			`${TEST_ORIGIN}/tools/cursor`,
		]);
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.data)).toEqual([
			`${TEST_API_ORIGIN}/api/library`,
		]);
		for (const fetched of loaded.fetchLog) {
			expect(fetched).not.toContain("/admin");
			expect(fetched).not.toContain("/account");
			expect(fetched).not.toContain("/api/auth");
			expect(fetched).not.toContain("/api/billing");
			expect(fetched).not.toContain("evil.test");
		}
	});
});

describe("warm-up of saved entries", () => {
	const pageFetch: FakeFetch = (input) => {
		const key = typeof input === "string" ? input : input.url;
		return key.endsWith("/offline")
			? Promise.reject(new TypeError("offline"))
			: Promise.resolve(pageResponse(html("Entry")));
	};

	test("a saved entry page is marked, keeps the mark and is not fetched twice a day", async () => {
		const loaded = loadServiceWorker({ fetch: pageFetch });
		const items = [{ kind: "saved", url: `${TEST_ORIGIN}/tools/cursor` }];
		const first = await loaded.dispatchMessage({ type: "un:warm", items });
		expect(first.reply).toEqual({ ok: true, result: 1 });
		const pages = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
		const stored = await pages.match(`${TEST_ORIGIN}/tools/cursor`);
		expect(stored?.headers.get("x-un-saved")).toBe("1");
		// A normal visit refreshes the copy and keeps the mark.
		await loaded
			.dispatchFetch(fakeRequest("/tools/cursor", { mode: "navigate" }))
			.idle();
		expect(
			(await pages.match(`${TEST_ORIGIN}/tools/cursor`))?.headers.get(
				"x-un-saved"
			)
		).toBe("1");
		const fetches = loaded.fetchLog.length;
		const second = await loaded.dispatchMessage({ type: "un:warm", items });
		expect(second.reply).toEqual({ ok: true, result: 0 });
		expect(loaded.fetchLog).toHaveLength(fetches);
	});

	test("at most 200 saved pages, 10 pages, 20 data answers and 150 build files per request", () => {
		const { api } = loadServiceWorker();
		expect(api.WARM_LIMITS).toEqual({
			saved: 200,
			page: 10,
			data: 20,
			asset: 150,
		});
		const many = (kind: string, count: number) =>
			Array.from({ length: count }, (_, index) => ({
				kind,
				url: `${TEST_ORIGIN}/tools/${kind}-${index}`,
			}));
		const kept = api.limitWarmItems([
			...many("saved", 260),
			...many("page", 30),
			...many("data", 30),
			...many("asset", 200),
			...many("other", 5),
			{ kind: "saved" },
			{ kind: "saved", url: 5 },
			null,
		]);
		const count = (kind: string) =>
			kept.filter((item) => item.kind === kind).length;
		expect(count("saved")).toBe(200);
		expect(count("page")).toBe(10);
		expect(count("data")).toBe(20);
		expect(count("asset")).toBe(150);
		expect(kept).toHaveLength(380);
		expect(api.limitWarmItems("text")).toEqual([]);
	});

	test("the /offline copy cannot be replaced through a warm-up", async () => {
		const loaded = loadServiceWorker({ fetch: pageFetch });
		const { reply } = await loaded.dispatchMessage({
			type: "un:warm",
			items: [
				{ kind: "page", url: `${TEST_ORIGIN}/offline` },
				{ kind: "saved", url: `${TEST_ORIGIN}/offline` },
			],
		});
		expect(reply).toEqual({ ok: true, result: 0 });
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([]);
	});
});
