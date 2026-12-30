import { describe, expect, test } from "bun:test";
import { DAY, url } from "./sw.fixtures";
import {
	fakeRequest,
	html,
	jsonResponse,
	loadServiceWorker,
	pageResponse,
	TEST_API_ORIGIN,
	TEST_ORIGIN,
} from "./sw-harness";

describe("install", () => {
	test("stores /offline, fetched without cookies, with its build files", async () => {
		const calls: Record<string, unknown>[] = [];
		const loaded = loadServiceWorker({
			fetch: (input, init) => {
				const key = typeof input === "string" ? input : input.url;
				calls.push({ url: key, ...init });
				if (key.endsWith("/offline")) {
					return Promise.resolve(
						pageResponse(
							html(
								"Offline | Update Night",
								'<script src="/_next/static/chunks/offline-1.js"></script><link rel="stylesheet" href="/_next/static/css/app.css">'
							)
						)
					);
				}
				return Promise.resolve(
					new Response("asset", {
						headers: { "cache-control": "public, max-age=31536000, immutable" },
					})
				);
			},
		});
		await loaded.dispatchLifecycle("install");
		expect(calls[0]).toMatchObject({
			url: `${TEST_ORIGIN}/offline`,
			credentials: "omit",
		});
		// A private page is kept in un-pages only, also this cookie-less one.
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([
			`${TEST_ORIGIN}/offline`,
		]);
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.meta)).toEqual([]);
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.static).sort()).toEqual([
			`${TEST_ORIGIN}/_next/static/chunks/offline-1.js`,
			`${TEST_ORIGIN}/_next/static/css/app.css`,
		]);
		// A new worker waits for the visitor.
		expect(loaded.skippedWaiting()).toBe(false);
	});

	test("does not fail when /offline cannot be fetched", async () => {
		const loaded = loadServiceWorker();
		await loaded.dispatchLifecycle("install");
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([]);
	});

	test("an /offline answer without the marker is not stored", async () => {
		const loaded = loadServiceWorker({
			fetch: () =>
				Promise.resolve(pageResponse(html("Offline"), { marked: false })),
		});
		await loaded.dispatchLifecycle("install");
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([]);
	});
});

describe("requests that are never cached and never answered from a cache", () => {
	test("auth and private requests do not touch a user cache, even when a copy exists", async () => {
		const loaded = loadServiceWorker({
			api: TEST_API_ORIGIN,
			fetch: () => Promise.resolve(jsonResponse({ user: "a" })),
		});
		const targets = [
			`${TEST_API_ORIGIN}/api/auth/get-session`,
			`${TEST_API_ORIGIN}/api/admin/users`,
			`${TEST_API_ORIGIN}/api/billing/subscription`,
			`${TEST_API_ORIGIN}/api/organizations`,
			`${TEST_API_ORIGIN}/api/chat/history`,
			`${TEST_API_ORIGIN}/api/library?token=abc`,
		];
		// A planted copy must never be given back.
		const data = await loaded.caches.open(loaded.api.CACHE_NAMES.data);
		for (const target of targets) {
			await data.put(target, new Response("planted"));
		}
		loaded.caches.log.length = 0;
		for (const target of targets) {
			const outcome = loaded.dispatchFetch(fakeRequest(target));
			expect(outcome.handled).toBe(false);
			await outcome.idle();
		}
		expect(loaded.caches.log).toEqual([]);
	});

	test("a private page is passed to the network and not stored", async () => {
		const loaded = loadServiceWorker({
			fetch: () => Promise.resolve(pageResponse(html("Admin"))),
		});
		for (const path of [
			"/admin",
			"/admin/users",
			"/account",
			"/settings/organizations",
			"/dashboard",
			"/org/acme",
			"/device?user_code=ABCD",
			"/success?checkout_id=1",
			"/dev/ui",
			"/ai",
			"/tools?code=abc&state=xyz",
		]) {
			const outcome = loaded.dispatchFetch(
				fakeRequest(path, { mode: "navigate" })
			);
			// Answered with the network answer as it is (this uses the preload request).
			expect(await (await outcome.response)?.text()).toContain("Admin");
			await outcome.idle();
		}
		expect(loaded.caches.log).toEqual([]);
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([]);
	});

	test("a private page offline gets the built-in page and no cache is read", async () => {
		const loaded = loadServiceWorker();
		const pages = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
		await pages.put(`${TEST_ORIGIN}/admin`, new Response("planted admin"));
		await pages.put(`${TEST_ORIGIN}/offline`, new Response("stored offline"));
		loaded.caches.log.length = 0;
		for (const path of ["/admin", "/account", "/tools?token=abc"]) {
			const outcome = loaded.dispatchFetch(
				fakeRequest(path, { mode: "navigate" })
			);
			const response = await outcome.response;
			expect(response?.status).toBe(503);
			const text = await response?.text();
			expect(text).toContain("You're offline");
			expect(text).not.toContain("planted");
			expect(text).not.toContain("stored offline");
			await outcome.idle();
		}
		expect(loaded.caches.log).toEqual([]);
	});

	test("a path the rules cannot judge is never cached", () => {
		const loaded = loadServiceWorker();
		for (const path of [
			"/tools/..%2fadmin",
			"/tools/%252e%252e/admin",
			"/tools%5cadmin",
			"/tools/%00",
			"/tools/%E0%A4%A",
		]) {
			expect(loaded.api.isNeverCache(new URL(`${TEST_ORIGIN}${path}`))).toBe(
				true
			);
		}
		expect(loaded.api.isNeverCache(url("/.well-known/security.txt"))).toBe(
			false
		);
		expect(loaded.api.isNeverCache(url("/tools/c%2B%2B"))).toBe(false);
	});

	test("POST, PUT, PATCH and DELETE are not handled", async () => {
		const loaded = loadServiceWorker({ api: TEST_API_ORIGIN });
		for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
			const outcome = loaded.dispatchFetch(
				fakeRequest(`${TEST_API_ORIGIN}/api/library/saves`, { method })
			);
			expect(outcome.handled).toBe(false);
			await outcome.idle();
		}
		expect(loaded.caches.log).toEqual([]);
		expect(loaded.fetchLog).toEqual([]);
	});

	test("a request with a Range header is not handled", () => {
		const loaded = loadServiceWorker();
		const outcome = loaded.dispatchFetch(
			fakeRequest("/_next/static/media/video.mp4", {
				headers: { range: "bytes=0-100" },
			})
		);
		expect(outcome.handled).toBe(false);
	});
});

describe("messages", () => {
	test("un:status tells a page that was loaded later whether requests fail", async () => {
		let online = true;
		const loaded = loadServiceWorker({
			fetch: () =>
				online
					? Promise.resolve(pageResponse(html("Tools")))
					: Promise.reject(new TypeError("offline")),
		});
		const networkOk = async () =>
			(
				(await loaded.dispatchMessage({ type: "un:status" })).reply as {
					result: { networkOk: boolean };
				}
			).result.networkOk;
		const visit = async () => {
			const outcome = loaded.dispatchFetch(
				fakeRequest("/tools", { mode: "navigate" })
			);
			const text = await (await outcome.response)?.text();
			await outcome.idle();
			return text;
		};
		expect(await networkOk()).toBe(true);
		await visit();
		expect(await networkOk()).toBe(true);
		online = false;
		// The stored copy is shown, and the worker knows the network failed.
		expect(await visit()).toContain("Tools");
		expect(await networkOk()).toBe(false);
		online = true;
		await visit();
		expect(await networkOk()).toBe(true);
	});

	test("a message from another origin is ignored", async () => {
		const loaded = loadServiceWorker();
		const cache = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
		await cache.put(`${TEST_ORIGIN}/tools`, new Response("x"));
		await loaded.dispatchMessage(
			{ type: "un:purge-user" },
			"https://evil.test"
		);
		await loaded.dispatchMessage(
			{ type: "un:skip-waiting" },
			"https://evil.test"
		);
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toHaveLength(1);
		expect(loaded.skippedWaiting()).toBe(false);
	});

	test("un:skip-waiting lets a waiting worker take over", async () => {
		const loaded = loadServiceWorker();
		await loaded.dispatchMessage({ type: "un:skip-waiting" });
		expect(loaded.skippedWaiting()).toBe(true);
	});

	test("unknown and malformed messages are ignored", async () => {
		const loaded = loadServiceWorker();
		for (const data of [null, "text", 1, {}, { type: 5 }, { type: "other" }]) {
			const { reply } = await loaded.dispatchMessage(data);
			expect(reply).toBeUndefined();
		}
	});
});

describe("build files", () => {
	test("a build file that is still in use gets a new time stamp after a week", async () => {
		const loaded = loadServiceWorker();
		const key = `${TEST_ORIGIN}/_next/static/chunks/main.js`;
		const cache = await loaded.caches.open(loaded.api.CACHE_NAMES.static);
		const old = Date.now() - 8 * DAY;
		await cache.put(
			key,
			new Response("code", { headers: { "x-un-cached-at": String(old) } })
		);
		const outcome = loaded.dispatchFetch(fakeRequest(key));
		expect(await (await outcome.response)?.text()).toBe("code");
		await outcome.idle();
		const touched = await cache.match(key);
		expect(Number(touched?.headers.get("x-un-cached-at"))).toBeGreaterThan(old);
		expect(await touched?.text()).toBe("code");
		// Served from the cache: the network was not asked.
		expect(loaded.fetchLog).toEqual([]);
	});
});
