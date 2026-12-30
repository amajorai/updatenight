import { describe, expect, test } from "bun:test";
import { DAY, tableFetch } from "./sw.fixtures";
import {
	fakeRequest,
	html,
	jsonResponse,
	loadServiceWorker,
	pageResponse,
	TEST_API_ORIGIN,
	TEST_ORIGIN,
} from "./sw-harness";

describe("documents: network first", () => {
	test("a good answer is given to the page and stored with its title", async () => {
		const loaded = loadServiceWorker({
			fetch: tableFetch({
				[`${TEST_ORIGIN}/tools`]: () =>
					pageResponse(html("Tools | Update Night")),
			}),
		});
		const outcome = loaded.dispatchFetch(
			fakeRequest("/tools", { mode: "navigate" })
		);
		expect(outcome.handled).toBe(true);
		expect(await (await outcome.response)?.text()).toContain("Tools");
		await outcome.idle();
		const cache = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
		const stored = await cache.match(`${TEST_ORIGIN}/tools`);
		expect(stored?.headers.get("x-un-title")).toBe(
			encodeURIComponent("Tools | Update Night")
		);
		expect(Number(stored?.headers.get("x-un-cached-at"))).toBeGreaterThan(0);
	});

	test("the preload answer is used when there is one", async () => {
		const loaded = loadServiceWorker();
		const outcome = loaded.dispatchFetch(
			fakeRequest("/news", { mode: "navigate" }),
			Promise.resolve(pageResponse(html("News")))
		);
		expect(await (await outcome.response)?.text()).toContain("News");
		await outcome.idle();
		expect(loaded.fetchLog).not.toContain(`${TEST_ORIGIN}/news`);
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([
			`${TEST_ORIGIN}/news`,
		]);
	});

	test("offline: the stored copy of that URL", async () => {
		let online = true;
		const loaded = loadServiceWorker({
			fetch: () =>
				online
					? Promise.resolve(pageResponse(html("Tools")))
					: Promise.reject(new TypeError("offline")),
		});
		await loaded
			.dispatchFetch(fakeRequest("/tools", { mode: "navigate" }))
			.idle();
		online = false;
		const outcome = loaded.dispatchFetch(
			fakeRequest("/tools", { mode: "navigate" })
		);
		expect(await (await outcome.response)?.text()).toContain("Tools");
		await outcome.idle();
		// The pages are told that requests fail.
		expect(loaded.posted).toContainEqual({ type: "un:network", ok: false });
	});

	test("offline and never visited: the precached /offline page", async () => {
		let online = true;
		const loaded = loadServiceWorker({
			fetch: () =>
				online
					? Promise.resolve(pageResponse(html("Offline page")))
					: Promise.reject(new TypeError("offline")),
		});
		await loaded.dispatchLifecycle("install");
		online = false;
		const outcome = loaded.dispatchFetch(
			fakeRequest("/tools/never-seen", { mode: "navigate" })
		);
		expect(await (await outcome.response)?.text()).toContain("Offline page");
	});

	test("offline, never visited and no /offline copy: the built-in page", async () => {
		const loaded = loadServiceWorker();
		const outcome = loaded.dispatchFetch(
			fakeRequest("/tools/never-seen", { mode: "navigate" })
		);
		const response = await outcome.response;
		expect(response?.status).toBe(503);
		expect(await response?.text()).toContain("You're offline");
	});

	test("a slow network gives the stored copy after the time limit", async () => {
		let slow = false;
		// The late answer is held until the stored copy has been given, so the
		// order does not depend on how fast the machine runs.
		let releaseFresh: () => void = () => undefined;
		const loaded = loadServiceWorker({
			fetch: () =>
				slow
					? new Promise((resolve) => {
							releaseFresh = () => resolve(pageResponse(html("Fresh")));
						})
					: Promise.resolve(pageResponse(html("Stored"))),
		});
		await loaded
			.dispatchFetch(fakeRequest("/tools", { mode: "navigate" }))
			.idle();
		slow = true;
		const outcome = loaded.dispatchFetch(
			fakeRequest("/tools", { mode: "navigate" })
		);
		expect(await (await outcome.response)?.text()).toContain("Stored");
		// The late answer still refreshes the copy.
		releaseFresh();
		await outcome.idle();
		const cache = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
		expect(await (await cache.match(`${TEST_ORIGIN}/tools`))?.text()).toContain(
			"Fresh"
		);
	});

	test("a page without the marker, a 404 and a redirect are not stored", async () => {
		const redirected = pageResponse(html("Moved"));
		Object.defineProperty(redirected, "redirected", { value: true });
		const loaded = loadServiceWorker({
			fetch: tableFetch({
				[`${TEST_ORIGIN}/profile`]: () =>
					pageResponse(html("Profile"), { marked: false }),
				[`${TEST_ORIGIN}/tools/missing`]: () =>
					pageResponse(html("Not found"), { status: 404 }),
				[`${TEST_ORIGIN}/tools/moved`]: () => redirected,
			}),
		});
		for (const path of ["/profile", "/tools/missing", "/tools/moved"]) {
			const outcome = loaded.dispatchFetch(
				fakeRequest(path, { mode: "navigate" })
			);
			await outcome.response;
			await outcome.idle();
		}
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([]);
	});

	test("a copy older than seven days is not used", async () => {
		const loaded = loadServiceWorker();
		const cache = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
		await cache.put(
			`${TEST_ORIGIN}/tools`,
			new Response(html("Too old"), {
				headers: { "x-un-cached-at": String(Date.now() - 8 * DAY) },
			})
		);
		const outcome = loaded.dispatchFetch(
			fakeRequest("/tools", { mode: "navigate" })
		);
		expect(await (await outcome.response)?.text()).toContain("You're offline");
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([]);
	});
});

describe("RSC payloads and API data", () => {
	const rscResponse = () =>
		new Response("0:[]", {
			headers: {
				"content-type": "text/x-component",
				"cache-control": "private, no-store",
				"x-un-offline": "1",
				vary: "rsc, next-router-state-tree",
			},
		});

	test("an RSC payload is stored under the full URL with _rsc and found again offline", async () => {
		let online = true;
		const loaded = loadServiceWorker({
			fetch: () =>
				online
					? Promise.resolve(rscResponse())
					: Promise.reject(new TypeError("offline")),
		});
		const request = () =>
			fakeRequest("/tools?_rsc=abc12", { headers: { rsc: "1" } });
		await loaded.dispatchFetch(request()).idle();
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([
			`${TEST_ORIGIN}/tools?_rsc=abc12`,
		]);
		online = false;
		expect(await (await loaded.dispatchFetch(request()).response)?.text()).toBe(
			"0:[]"
		);
	});

	test("an RSC miss offline fails, so the router falls back to a page load", async () => {
		const loaded = loadServiceWorker();
		const outcome = loaded.dispatchFetch(
			fakeRequest("/tools?_rsc=zzz", { headers: { rsc: "1" } })
		);
		expect(outcome.handled).toBe(true);
		await expect(outcome.response).rejects.toThrow();
	});

	test("an API answer is stored and used when the network fails", async () => {
		let online = true;
		const loaded = loadServiceWorker({
			api: TEST_API_ORIGIN,
			fetch: () =>
				online
					? Promise.resolve(jsonResponse({ items: [1] }))
					: Promise.reject(new TypeError("offline")),
		});
		const request = () => fakeRequest(`${TEST_API_ORIGIN}/api/library`);
		await loaded.dispatchFetch(request()).idle();
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.data)).toEqual([
			`${TEST_API_ORIGIN}/api/library`,
		]);
		online = false;
		expect(
			await (await loaded.dispatchFetch(request()).response)?.json()
		).toEqual({ items: [1] });
	});

	test("an API answer marked private or no-store is not stored, marker or not", async () => {
		const loaded = loadServiceWorker({
			api: TEST_API_ORIGIN,
			fetch: () =>
				Promise.resolve(
					jsonResponse(
						{ secret: true },
						{ "cache-control": "private", "x-un-offline": "1" }
					)
				),
		});
		await loaded
			.dispatchFetch(fakeRequest(`${TEST_API_ORIGIN}/api/library`))
			.idle();
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.data)).toEqual([]);
	});

	test("an API miss offline fails like a normal failed request", async () => {
		const loaded = loadServiceWorker({ api: TEST_API_ORIGIN });
		const outcome = loaded.dispatchFetch(
			fakeRequest(`${TEST_API_ORIGIN}/api/news`)
		);
		await expect(outcome.response).rejects.toThrow();
	});
});
