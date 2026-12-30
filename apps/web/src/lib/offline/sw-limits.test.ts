import { describe, expect, test } from "bun:test";
import { DAY } from "./sw.fixtures";
import {
	html,
	loadServiceWorker,
	TEST_API_ORIGIN,
	TEST_ORIGIN,
} from "./sw-harness";

describe("which responses may be stored", () => {
	const { api } = loadServiceWorker();
	const stub = (fields: Record<string, unknown>) => ({
		status: 200,
		type: "basic",
		redirected: false,
		headers: new Headers(),
		...fields,
	});

	test("a plain 200 is stored", () => {
		expect(api.isStorableResponse(stub({}))).toBe(true);
		expect(api.isStorableResponse(stub({ type: "cors" }))).toBe(true);
	});

	const markedHeaders = () =>
		new Headers({
			"cache-control": "private, no-store",
			"x-un-offline": "1",
		});

	test("anything but status 200 is not", () => {
		for (const status of [201, 204, 206, 301, 302, 304, 401, 403, 404, 500]) {
			expect(api.isStorableResponse(stub({ status }))).toBe(false);
			expect(
				api.isStorablePage(stub({ status, headers: markedHeaders() }))
			).toBe(false);
		}
	});

	test("opaque and redirected answers are not", () => {
		expect(api.isStorableResponse(stub({ type: "opaque", status: 0 }))).toBe(
			false
		);
		expect(api.isStorableResponse(stub({ type: "opaqueredirect" }))).toBe(
			false
		);
		expect(api.isStorableResponse(stub({ redirected: true }))).toBe(false);
		expect(api.isStorableResponse(null)).toBe(false);
		// Not as a page either, marker or not.
		for (const fields of [
			{ type: "opaque", status: 0 },
			{ type: "opaqueredirect" },
			{ type: "error", status: 0 },
			{ redirected: true },
		]) {
			expect(
				api.isStorablePage(stub({ ...fields, headers: markedHeaders() }))
			).toBe(false);
		}
		expect(api.isStorablePage(null)).toBe(false);
	});

	test("no-store and private are not stored", () => {
		for (const value of [
			"no-store",
			"private",
			"private, max-age=60",
			"No-Store",
			"public, NO-STORE",
			"private, no-cache, no-store, max-age=0, must-revalidate",
		]) {
			const response = stub({
				headers: new Headers({ "cache-control": value }),
			});
			expect(api.isStorableResponse(response)).toBe(false);
			// Without the marker of the app server, not even as a page.
			expect(api.isStorablePage(response)).toBe(false);
		}
	});

	test("a private page is stored only with the X-UN-Offline marker and only as a page", () => {
		const marked = stub({ headers: markedHeaders() });
		expect(api.isStorablePage(marked)).toBe(true);
		// The marker does not open the rule for API data and the public caches.
		expect(api.isStorableResponse(marked)).toBe(false);
	});

	test("the marker must be exactly 1 and the answer must be same-origin", () => {
		for (const value of ["0", "true", "yes", "11", "1 1"]) {
			const headers = new Headers({ "cache-control": "private, no-store" });
			headers.set("x-un-offline", value);
			expect(api.isStorablePage(stub({ headers }))).toBe(false);
		}
		expect(
			api.isStorablePage(stub({ type: "cors", headers: markedHeaders() }))
		).toBe(false);
		// A page without the marker is not stored, whatever its Cache-Control says.
		expect(
			api.isStorablePage(
				stub({
					headers: new Headers({ "cache-control": "public, max-age=60" }),
				})
			)
		).toBe(false);
	});
});

describe("trim limits", () => {
	const { api } = loadServiceWorker();
	const now = 1_800_000_000_000;

	test("the decided limits", () => {
		expect(api.LIMITS.documents).toEqual({ maxEntries: 80, maxAgeMs: 7 * DAY });
		expect(api.LIMITS.saved).toEqual({ maxEntries: 200, maxAgeMs: 7 * DAY });
		expect(api.LIMITS.rsc).toEqual({ maxEntries: 300, maxAgeMs: 7 * DAY });
		expect(api.LIMITS.data).toEqual({ maxEntries: 300, maxAgeMs: 7 * DAY });
		expect(api.LIMITS.images).toEqual({ maxEntries: 300, maxAgeMs: 30 * DAY });
	});

	test("drops what is older than the age limit", () => {
		const entries = [
			{ key: "fresh", cachedAt: now - DAY },
			{ key: "edge", cachedAt: now - 7 * DAY },
			{ key: "old", cachedAt: now - 7 * DAY - 1 },
			{ key: "no-time", cachedAt: 0 },
		];
		expect(
			api.selectForTrim(entries, { maxEntries: 10, maxAgeMs: 7 * DAY }, now)
		).toEqual(["old", "no-time"]);
	});

	test("drops the oldest first above the count limit", () => {
		const entries = [
			{ key: "c", cachedAt: now - 3000 },
			{ key: "a", cachedAt: now - 1000 },
			{ key: "d", cachedAt: now - 4000 },
			{ key: "b", cachedAt: now - 2000 },
		];
		expect(
			api.selectForTrim(entries, { maxEntries: 2, maxAgeMs: DAY }, now)
		).toEqual(["c", "d"]);
		expect(
			api.selectForTrim(entries, { maxEntries: 4, maxAgeMs: DAY }, now)
		).toEqual([]);
	});

	test("documents and RSC payloads of un-pages have their own limits", () => {
		const entries: { key: string; cachedAt: number }[] = [];
		for (let index = 0; index < 85; index += 1) {
			entries.push({
				key: `${TEST_ORIGIN}/tools/${index}`,
				cachedAt: now - index * 1000,
			});
		}
		for (let index = 0; index < 305; index += 1) {
			entries.push({
				key: `${TEST_ORIGIN}/tools/${index}?_rsc=x`,
				cachedAt: now - index * 1000,
			});
		}
		const doomed = api.planTrim(api.CACHE_NAMES.pages, entries, now);
		const documents = doomed.filter((key) => !key.includes("_rsc"));
		const payloads = doomed.filter((key) => key.includes("_rsc"));
		expect(documents).toHaveLength(5);
		expect(payloads).toHaveLength(5);
		expect(documents).toContain(`${TEST_ORIGIN}/tools/84`);
		expect(documents).not.toContain(`${TEST_ORIGIN}/tools/79`);
		expect(payloads).toContain(`${TEST_ORIGIN}/tools/304?_rsc=x`);
	});

	test("saved entry pages have their own limit of 200 and the /offline copy is never trimmed", () => {
		const entries: { key: string; cachedAt: number; saved?: boolean }[] = [];
		for (let index = 0; index < 80; index += 1) {
			entries.push({
				key: `${TEST_ORIGIN}/news/${index}`,
				cachedAt: now - index * 1000,
			});
		}
		for (let index = 0; index < 203; index += 1) {
			entries.push({
				key: `${TEST_ORIGIN}/tools/${index}`,
				cachedAt: now - index * 1000,
				saved: true,
			});
		}
		// Older than every limit, and still kept.
		entries.push({ key: `${TEST_ORIGIN}/offline`, cachedAt: now - 30 * DAY });
		const doomed = api.planTrim(api.CACHE_NAMES.pages, entries, now);
		expect(doomed.sort()).toEqual(
			[
				`${TEST_ORIGIN}/tools/200`,
				`${TEST_ORIGIN}/tools/201`,
				`${TEST_ORIGIN}/tools/202`,
			].sort()
		);
	});

	test("un-data and un-images are cut at 300 entries", () => {
		const entries = Array.from({ length: 310 }, (_, index) => ({
			key: `${TEST_API_ORIGIN}/api/entries/tool/${index}`,
			cachedAt: now - index * 1000,
		}));
		expect(api.planTrim(api.CACHE_NAMES.data, entries, now)).toHaveLength(10);
		expect(api.planTrim(api.CACHE_NAMES.images, entries, now)).toHaveLength(10);
		expect(api.planTrim(api.CACHE_NAMES.meta, entries, now)).toEqual([]);
	});

	test("trimCache deletes the chosen entries from the cache", async () => {
		const loaded = loadServiceWorker();
		const cache = await loaded.caches.open(loaded.api.CACHE_NAMES.data);
		const at = Date.now();
		await cache.put(
			`${TEST_API_ORIGIN}/api/news`,
			new Response("new", { headers: { "x-un-cached-at": String(at) } })
		);
		await cache.put(
			`${TEST_API_ORIGIN}/api/brands`,
			new Response("old", {
				headers: { "x-un-cached-at": String(at - 8 * DAY) },
			})
		);
		expect(await loaded.api.trimCache(loaded.api.CACHE_NAMES.data)).toBe(1);
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.data)).toEqual([
			`${TEST_API_ORIGIN}/api/news`,
		]);
	});
});

describe("cache names", () => {
	test("carry the version", () => {
		const { api } = loadServiceWorker();
		expect(api.CACHE_NAMES).toEqual({
			static: `un-static-${api.VERSION}`,
			images: `un-images-${api.VERSION}`,
			pages: `un-pages-${api.VERSION}`,
			data: `un-data-${api.VERSION}`,
			meta: `un-meta-${api.VERSION}`,
		});
		expect(api.USER_CACHES).toEqual([
			api.CACHE_NAMES.pages,
			api.CACHE_NAMES.data,
		]);
		expect(api.USER_DATABASES).toEqual(["un-outbox"]);
	});

	test("old un- caches are obsolete, other caches are left alone", () => {
		const { api } = loadServiceWorker();
		expect(
			api.obsoleteCacheNames([
				...api.CURRENT_CACHES,
				"un-static-v0",
				"un-pages-v0",
				"un-anything",
				"other-app-cache",
				"workbox-precache",
			])
		).toEqual(["un-static-v0", "un-pages-v0", "un-anything"]);
	});

	test("activate deletes them, turns on navigation preload and claims the page", async () => {
		const loaded = loadServiceWorker();
		await loaded.caches.open("un-pages-v0");
		await loaded.caches.open("un-static-v0");
		await loaded.caches.open("other-app-cache");
		await loaded.caches.open(loaded.api.CACHE_NAMES.static);
		await loaded.dispatchLifecycle("activate");
		const names = await loaded.caches.keys();
		expect(names).not.toContain("un-pages-v0");
		expect(names).not.toContain("un-static-v0");
		expect(names).toContain("other-app-cache");
		expect(names).toContain(loaded.api.CACHE_NAMES.static);
		expect(loaded.preloadEnabled()).toBe(true);
		expect(loaded.claimed()).toBe(true);
	});
});

describe("reading a document", () => {
	const { api } = loadServiceWorker();

	test("title", () => {
		expect(api.extractTitle(html("Cursor | Update Night"))).toBe(
			"Cursor | Update Night"
		);
		expect(api.extractTitle(html("Tools &amp; SDKs"))).toBe("Tools & SDKs");
		expect(api.extractTitle("<html></html>")).toBe("");
	});

	test("build files", () => {
		const page =
			'<link rel="stylesheet" href="/_next/static/css/a1.css"><script src="/_next/static/chunks/main-2.js" async></script>' +
			'self.__next_f.push([1,"\\"/_next/static/chunks/app/tools/page-3.js\\""])' +
			'<link rel="preload" href="/_next/static/media/font.woff2" as="font">' +
			'<img src="/_next/image?url=x"><img src="/logo.svg"><a href="/tools">x</a><script src="https://cdn.test/x.js"></script>';
		expect(api.extractAssetUrls(page, TEST_ORIGIN).sort()).toEqual([
			`${TEST_ORIGIN}/_next/static/chunks/app/tools/page-3.js`,
			`${TEST_ORIGIN}/_next/static/chunks/main-2.js`,
			`${TEST_ORIGIN}/_next/static/css/a1.css`,
			`${TEST_ORIGIN}/_next/static/media/font.woff2`,
			`${TEST_ORIGIN}/logo.svg`,
		]);
	});

	test("the cache key of a page drops the fragment and keeps the query", () => {
		expect(api.pageKey(new URL(`${TEST_ORIGIN}/tools?category=ai#top`))).toBe(
			`${TEST_ORIGIN}/tools?category=ai`
		);
	});
});
