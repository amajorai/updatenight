import { describe, expect, test } from "bun:test";
import {
	type FakeFetch,
	fakeRequest,
	jsonResponse,
	loadServiceWorker,
	pageResponse,
	TEST_API_ORIGIN,
	TEST_ORIGIN,
} from "./sw-harness";

const DAY = 86_400_000;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const config = { origin: TEST_ORIGIN, apiOrigin: TEST_API_ORIGIN };

function url(path: string, origin = TEST_ORIGIN): URL {
	return new URL(path, origin);
}

function html(title: string, extra = ""): string {
	return `<!doctype html><html><head><title>${title}</title>${extra}</head><body>${title}</body></html>`;
}

/** Waits until the clock has moved past the current millisecond, without a sleep. */
async function nextMillisecond(): Promise<number> {
	const start = Date.now();
	let now = start;
	while (now === start) {
		await Promise.resolve();
		now = Date.now();
	}
	return now;
}

/** A fetch fake that answers from a table of URL to response factory. */
function tableFetch(table: Record<string, () => Response>): FakeFetch {
	return (input) => {
		const key = typeof input === "string" ? input : input.url;
		const make = table[new URL(key, TEST_ORIGIN).href];
		return make
			? Promise.resolve(make())
			: Promise.reject(new TypeError("offline"));
	};
}

describe("never-cache list", () => {
	const { api } = loadServiceWorker({ api: TEST_API_ORIGIN });

	// The decided list. A path taken out of sw.js fails here.
	const REQUIRED = [
		"/api/auth",
		"/admin",
		"/account",
		"/settings",
		"/dashboard",
		"/org",
		"/device",
		"/success",
		"/dev",
		"/ai",
		"/api/admin",
		"/api/billing",
		"/api/checkout",
		"/api/chat",
		"/api/keys",
		"/api/org",
		"/api/organizations",
	];

	test("holds every decided path", () => {
		for (const path of REQUIRED) {
			expect(api.NEVER_CACHE_PATHS).toContain(path);
		}
		expect(api.NEVER_CACHE_QUERY_WORDS).toEqual(["token", "code", "state"]);
	});

	test("every listed path and everything below it is never cached, on any origin", () => {
		for (const path of api.NEVER_CACHE_PATHS) {
			for (const origin of [
				TEST_ORIGIN,
				TEST_API_ORIGIN,
				"https://other.test",
			]) {
				expect(api.isNeverCache(url(path, origin))).toBe(true);
				expect(api.isNeverCache(url(`${path}/`, origin))).toBe(true);
				expect(api.isNeverCache(url(`${path}/a/b?x=1`, origin))).toBe(true);
			}
		}
	});

	test("auth routes", () => {
		for (const path of [
			"/api/auth/get-session",
			"/api/auth/sign-in/email",
			"/api/auth/sign-up/email",
			"/api/auth/sign-out",
			"/api/auth/callback/github",
		]) {
			expect(api.isNeverCache(url(path, TEST_API_ORIGIN))).toBe(true);
		}
	});

	test("matches whole path segments only", () => {
		for (const path of [
			"/administrators",
			"/devices",
			"/developers",
			"/aisle",
			"/organic",
			"/accounting",
			"/tools/admin",
			"/tools/ai",
			"/api/authors",
		]) {
			expect(api.isNeverCache(url(path))).toBe(false);
		}
	});

	test("upper case, percent-encoding and doubled slashes do not get around it", () => {
		for (const path of [
			"/Admin",
			"/ADMIN/users",
			"/%61dmin",
			"//admin",
			"/admin//users",
			"/api//auth/get-session",
			"/API/Auth/sign-in/email",
		]) {
			expect(api.isNeverCache(new URL(`${TEST_ORIGIN}${path}`))).toBe(true);
		}
	});

	test("a query parameter named after token, code or state is never cached", () => {
		for (const query of [
			"?token=abc",
			"?code=abc&state=xyz",
			"?state=xyz",
			"?access_token=abc",
			"?id_token=abc",
			"?user_code=ABCD",
			"?Token=abc",
			"?q=1&resetToken=abc",
		]) {
			expect(api.isNeverCache(url(`/tools${query}`))).toBe(true);
		}
	});

	test("the words in a value do not block a catalog page", () => {
		for (const path of [
			"/tools?category=code-editors",
			"/search?q=state+machines",
			"/search?q=token",
			"/tools",
			"/library",
			"/news",
		]) {
			expect(api.isNeverCache(url(path))).toBe(false);
		}
	});

	test("a never-cache request is never classified for a cache", () => {
		for (const path of api.NEVER_CACHE_PATHS) {
			for (const mode of ["navigate", "cors"]) {
				for (const origin of [TEST_ORIGIN, TEST_API_ORIGIN]) {
					expect(
						api.classifyRequest(
							{ method: "GET", url: `${origin}${path}/x`, mode },
							config
						)
					).toBe("bypass");
				}
			}
		}
		expect(
			api.classifyRequest(
				{
					method: "GET",
					url: `${TEST_ORIGIN}/tools?token=1`,
					mode: "navigate",
				},
				config
			)
		).toBe("bypass");
	});
});

describe("request classification", () => {
	const { api } = loadServiceWorker({ api: TEST_API_ORIGIN });
	const classify = (
		path: string,
		extra: Partial<Parameters<typeof api.classifyRequest>[0]> = {},
		origin = TEST_ORIGIN
	) =>
		api.classifyRequest(
			{ method: "GET", url: `${origin}${path}`, mode: "cors", ...extra },
			config
		);

	test("only GET is handled", () => {
		for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD"]) {
			expect(classify("/tools", { method, mode: "navigate" })).toBe("bypass");
			expect(classify("/api/library", { method }, TEST_API_ORIGIN)).toBe(
				"bypass"
			);
		}
	});

	test("a request with a Range header is not handled", () => {
		expect(classify("/tools", { mode: "navigate", range: true })).toBe(
			"bypass"
		);
		expect(classify("/_next/static/media/a.woff2", { range: true })).toBe(
			"bypass"
		);
	});

	test("documents", () => {
		expect(classify("/", { mode: "navigate" })).toBe("navigate");
		expect(classify("/tools/cursor", { mode: "navigate" })).toBe("navigate");
		expect(classify("/library", { mode: "navigate" })).toBe("navigate");
	});

	test("RSC payloads by header or by _rsc", () => {
		expect(classify("/tools?_rsc=abc", { rsc: true })).toBe("rsc");
		expect(classify("/tools?_rsc=abc")).toBe("rsc");
		expect(classify("/tools", { rsc: true })).toBe("rsc");
	});

	test("API data on the API origin, allow list only", () => {
		for (const path of [
			"/api/entries?kind=tool&limit=200",
			"/api/entries/tool/cursor",
			"/api/news?days=7",
			"/api/brands",
			"/api/library",
			"/api/library/collections",
		]) {
			expect(classify(path, {}, TEST_API_ORIGIN)).toBe("data");
		}
		for (const path of [
			// The page keeps the catalog index in IndexedDB, not the worker.
			"/api/catalog/offline-index",
			"/api/search",
			"/api/community/posts",
			"/api/unknown",
			"/health",
			"/mcp",
			"/ai/chat",
		]) {
			expect(classify(path, {}, TEST_API_ORIGIN)).toBe("bypass");
		}
	});

	test("build files, public files and images", () => {
		expect(classify("/_next/static/chunks/app-123.js")).toBe("static");
		expect(classify("/_next/static/css/a.css")).toBe("static");
		expect(classify("/site.webmanifest")).toBe("asset");
		expect(classify("/favicon.ico")).toBe("asset");
		expect(classify("/fonts/a.woff2")).toBe("asset");
		expect(classify("/_next/image?url=%2Fa.png&w=640&q=75")).toBe("image");
		expect(classify("/morph-slider-hero.png")).toBe("image");
		expect(classify("/og/tool/cursor", { destination: "image" })).toBe("image");
	});

	test("other origins and other requests go to the network untouched", () => {
		expect(
			classify("/a.png", { destination: "image" }, "https://cdn.test")
		).toBe("bypass");
		expect(classify("/tools", { mode: "navigate" }, "https://evil.test")).toBe(
			"bypass"
		);
		expect(classify("/sitemap.xml")).toBe("bypass");
		expect(classify("/sw.js")).toBe("bypass");
		expect(
			api.classifyRequest(
				{ method: "GET", url: "chrome-extension://abc/x.js", mode: "cors" },
				config
			)
		).toBe("bypass");
		expect(
			api.classifyRequest(
				{ method: "GET", url: "not a url", mode: "cors" },
				config
			)
		).toBe("bypass");
	});

	test("without a valid API origin no API answer is cached", () => {
		expect(
			api.classifyRequest(
				{ method: "GET", url: `${TEST_API_ORIGIN}/api/entries`, mode: "cors" },
				{ origin: TEST_ORIGIN, apiOrigin: null }
			)
		).toBe("bypass");
	});
});

describe("API origin from the registration URL", () => {
	const { api } = loadServiceWorker();

	test("falls back to the page origin when none is given", () => {
		expect(api.parseApiOrigin(null, TEST_ORIGIN)).toBe(TEST_ORIGIN);
		expect(api.parseApiOrigin("", TEST_ORIGIN)).toBe(TEST_ORIGIN);
		expect(api.config.apiOrigin).toBe(TEST_ORIGIN);
	});

	test("accepts a bare https origin and http on this computer", () => {
		expect(api.parseApiOrigin("https://api.updatenight.com", TEST_ORIGIN)).toBe(
			"https://api.updatenight.com"
		);
		expect(api.parseApiOrigin("http://localhost:3141", TEST_ORIGIN)).toBe(
			"http://localhost:3141"
		);
		expect(api.parseApiOrigin("http://127.0.0.1:3000", TEST_ORIGIN)).toBe(
			"http://127.0.0.1:3000"
		);
	});

	test("rejects everything that is not a bare origin", () => {
		for (const value of [
			"https://api.test/",
			"https://api.test/path",
			"https://api.test?x=1",
			"https://user:pass@api.test",
			"http://api.test",
			"javascript:alert(1)",
			"data:text/plain,x",
			"api.test",
			"//api.test",
		]) {
			expect(api.parseApiOrigin(value, TEST_ORIGIN)).toBeNull();
		}
	});

	test("the worker reads it from its own URL", () => {
		const loaded = loadServiceWorker({ api: TEST_API_ORIGIN });
		expect(loaded.api.config.apiOrigin).toBe(TEST_API_ORIGIN);
		const bad = loadServiceWorker({ api: "https://api.test/path" });
		expect(bad.api.config.apiOrigin).toBeNull();
	});
});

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

describe("purge of the user scoped data", () => {
	async function filled(fetch?: FakeFetch) {
		const loaded = loadServiceWorker({ api: TEST_API_ORIGIN, fetch });
		const { CACHE_NAMES } = loaded.api;
		const at = { headers: { "x-un-cached-at": String(Date.now()) } };
		const put = async (name: string, key: string) =>
			(await loaded.caches.open(name)).put(key, new Response("x", at));
		await put(CACHE_NAMES.pages, `${TEST_ORIGIN}/library`);
		await put(CACHE_NAMES.pages, `${TEST_ORIGIN}/library?_rsc=1`);
		await put(CACHE_NAMES.data, `${TEST_API_ORIGIN}/api/library`);
		await put(CACHE_NAMES.static, `${TEST_ORIGIN}/_next/static/a.js`);
		await put(CACHE_NAMES.images, `${TEST_ORIGIN}/logo.png`);
		await put(CACHE_NAMES.pages, `${TEST_ORIGIN}/offline`);
		return loaded;
	}

	function expectPurged(loaded: Awaited<ReturnType<typeof filled>>) {
		const { CACHE_NAMES } = loaded.api;
		expect(loaded.caches.urls(CACHE_NAMES.pages)).toEqual([]);
		expect(loaded.caches.urls(CACHE_NAMES.data)).toEqual([]);
		expect(loaded.deletedDatabases).toContain("un-outbox");
		// The public caches stay.
		expect(loaded.caches.urls(CACHE_NAMES.static)).toHaveLength(1);
		expect(loaded.caches.urls(CACHE_NAMES.images)).toHaveLength(1);
		// un-meta holds nothing but the hash of the user id.
		for (const key of loaded.caches.urls(CACHE_NAMES.meta)) {
			expect(key).toBe(`${TEST_ORIGIN}/__un/meta/user`);
		}
	}

	test("on the un:purge-user message, and the pages are told", async () => {
		const loaded = await filled();
		const { reply } = await loaded.dispatchMessage({ type: "un:purge-user" });
		expectPurged(loaded);
		expect(reply).toEqual({ ok: true, result: true });
		expect(loaded.posted).toContainEqual({
			type: "un:purged",
			reason: "message",
		});
	});

	test("when the page reports a session for the first time", async () => {
		const loaded = await filled();
		await loaded.dispatchMessage({ type: "un:session", userId: "user-a" });
		expectPurged(loaded);
	});

	test("not when the same user is reported again", async () => {
		const loaded = await filled();
		await loaded.dispatchMessage({ type: "un:session", userId: "user-a" });
		const { CACHE_NAMES } = loaded.api;
		const cache = await loaded.caches.open(CACHE_NAMES.pages);
		await cache.put(`${TEST_ORIGIN}/library`, new Response("mine"));
		const epoch = loaded.api.getUserEpoch();
		await loaded.dispatchMessage({ type: "un:session", userId: "user-a" });
		expect(loaded.caches.urls(CACHE_NAMES.pages)).toEqual([
			`${TEST_ORIGIN}/library`,
		]);
		expect(loaded.api.getUserEpoch()).toBe(epoch);
	});

	test("when another user is reported, and when the user signed out", async () => {
		for (const next of ["user-b", null]) {
			const loaded = await filled();
			await loaded.dispatchMessage({ type: "un:session", userId: "user-a" });
			const cache = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
			await cache.put(`${TEST_ORIGIN}/library`, new Response("of user a"));
			loaded.deletedDatabases.length = 0;
			await loaded.dispatchMessage({ type: "un:session", userId: next });
			expectPurged(loaded);
		}
	});

	test("when a signed-out visitor signs in", async () => {
		const loaded = await filled();
		await loaded.dispatchMessage({ type: "un:session", userId: null });
		const cache = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
		await cache.put(`${TEST_ORIGIN}/tools`, new Response("anonymous"));
		await loaded.dispatchMessage({ type: "un:session", userId: "user-a" });
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([]);
	});

	test("only a hash of the user id is stored", async () => {
		const loaded = await filled();
		await loaded.dispatchMessage({
			type: "un:session",
			userId: "user-secret-id",
		});
		const meta = await loaded.caches.open(loaded.api.CACHE_NAMES.meta);
		const stored = await (
			await meta.match(`${TEST_ORIGIN}/__un/meta/user`)
		)?.text();
		expect(stored).toMatch(SHA256_HEX);
		expect(stored).not.toContain("user-secret-id");
		expect(stored).toBe(await loaded.api.hashUserId("user-secret-id"));
		expect(await loaded.api.hashUserId("user-a")).not.toBe(
			await loaded.api.hashUserId("user-b")
		);
	});

	test("a session message with a bad user id changes nothing", async () => {
		const loaded = await filled();
		for (const userId of [undefined, 42, "", { id: "a" }, "x".repeat(201)]) {
			await loaded.dispatchMessage({ type: "un:session", userId });
		}
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toHaveLength(3);
		expect(loaded.api.getUserEpoch()).toBe(0);
	});

	test("when the worker sees sign-out, sign-in or sign-up pass, with any method", async () => {
		const cases = [
			{ path: "/api/auth/sign-out", method: "POST" },
			{ path: "/api/auth/sign-in/email", method: "POST" },
			{ path: "/api/auth/sign-in/social", method: "POST" },
			{ path: "/api/auth/sign-up/email", method: "POST" },
			{ path: "/api/auth/sign-out", method: "GET" },
			{ path: "/api/auth/callback/github", method: "GET" },
			{ path: "/api/auth/verify-email", method: "GET" },
			// Every auth request that is not a GET may change who is signed in.
			{ path: "/api/auth/organization/set-active", method: "POST" },
			{ path: "/api/auth/admin/impersonate-user", method: "POST" },
			{ path: "/api/auth/revoke-sessions", method: "POST" },
		];
		for (const { path, method } of cases) {
			const loaded = await filled(() =>
				Promise.resolve(jsonResponse({ token: "session-token" }))
			);
			const outcome = loaded.dispatchFetch(
				fakeRequest(`${TEST_API_ORIGIN}${path}`, { method })
			);
			// The answer of the network is passed on as it is.
			expect(await (await outcome.response)?.json()).toEqual({
				token: "session-token",
			});
			await outcome.idle();
			expectPurged(loaded);
			// Purged before and after the request.
			expect(
				loaded.posted.filter(
					(message) =>
						(message as { type?: string }).type === "un:purged" &&
						(message as { reason?: string }).reason === "auth-request"
				)
			).toHaveLength(2);
			expect(loaded.api.getUserEpoch()).toBeGreaterThanOrEqual(2);
			// The auth answer itself is stored nowhere.
			for (const name of loaded.api.CURRENT_CACHES) {
				for (const key of loaded.caches.urls(name)) {
					expect(key).not.toContain("/api/auth/");
				}
			}
		}
	});

	test("also when the auth request fails", async () => {
		const loaded = await filled();
		const outcome = loaded.dispatchFetch(
			fakeRequest(`${TEST_API_ORIGIN}/api/auth/sign-out`, { method: "POST" })
		);
		await expect(outcome.response).rejects.toThrow();
		await outcome.idle();
		expectPurged(loaded);
	});

	test("reading the session or the organizations does not purge", async () => {
		const loaded = await filled(() => Promise.resolve(jsonResponse({})));
		for (const path of [
			"/api/auth/get-session",
			"/api/auth/organization/list",
			"/api/auth/customer/state",
		]) {
			const outcome = loaded.dispatchFetch(
				fakeRequest(`${TEST_API_ORIGIN}${path}`)
			);
			expect(outcome.handled).toBe(false);
			await outcome.idle();
		}
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toHaveLength(3);
		expect(loaded.api.getUserEpoch()).toBe(0);
	});

	test("a purge does not wait for a running warm-up, and stops it", async () => {
		const waiting: ((response: Response) => void)[] = [];
		let started = 0;
		let fourStarted: () => void = () => undefined;
		const allFourStarted = new Promise<void>((resolve) => {
			fourStarted = resolve;
		});
		const loaded = loadServiceWorker({
			fetch: (input) => {
				const key = typeof input === "string" ? input : input.url;
				if (key.endsWith("/offline")) {
					return Promise.reject(new TypeError("offline"));
				}
				started += 1;
				if (started === 4) {
					fourStarted();
				}
				return new Promise<Response>((resolve) => {
					waiting.push(resolve);
				});
			},
		});
		const items = Array.from({ length: 12 }, (_, index) => ({
			kind: "saved",
			url: `${TEST_ORIGIN}/tools/${index}`,
		}));
		const warming = loaded.dispatchMessage({ type: "un:warm", items });
		// Four requests are under way and hang; a fifth can only start when one
		// of them answers.
		await allFourStarted;
		expect(started).toBe(4);
		const { reply } = await loaded.dispatchMessage({ type: "un:purge-user" });
		expect(reply).toEqual({ ok: true, result: true });
		// The answers of the earlier user arrive after the purge.
		for (const release of waiting.splice(0)) {
			release(pageResponse(html("Saved by the earlier user")));
		}
		await warming;
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([]);
		// No further request was started after the purge.
		expect(started).toBe(4);
	});

	test("the /offline copy is fetched again after a purge, without cookies", async () => {
		const calls: Record<string, unknown>[] = [];
		const loaded = loadServiceWorker({
			fetch: (input, init) => {
				calls.push({
					url: typeof input === "string" ? input : input.url,
					...init,
				});
				return Promise.resolve(pageResponse(html("Offline | Update Night")));
			},
		});
		const pages = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
		await pages.put(`${TEST_ORIGIN}/library`, new Response("mine"));
		await loaded.dispatchMessage({ type: "un:purge-user" });
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([
			`${TEST_ORIGIN}/offline`,
		]);
		expect(calls).toEqual([
			{ url: `${TEST_ORIGIN}/offline`, credentials: "omit", cache: "no-store" },
		]);
	});

	test("a visit to /offline does not replace the cookie-less copy", async () => {
		let online = true;
		const loaded = loadServiceWorker({
			fetch: (_input, init) => {
				if (!online) {
					return Promise.reject(new TypeError("offline"));
				}
				return Promise.resolve(
					pageResponse(
						html(
							init?.credentials === "omit" ? "Anonymous copy" : "Signed-in copy"
						)
					)
				);
			},
		});
		await loaded.dispatchLifecycle("install");
		const outcome = loaded.dispatchFetch(
			fakeRequest("/offline", { mode: "navigate" })
		);
		expect(await (await outcome.response)?.text()).toContain("Signed-in copy");
		await outcome.idle();
		online = false;
		const offline = loaded.dispatchFetch(
			fakeRequest("/offline", { mode: "navigate" })
		);
		expect(await (await offline.response)?.text()).toContain("Anonymous copy");
	});

	test("a request cannot set the marker itself", async () => {
		const loaded = loadServiceWorker({
			fetch: () =>
				Promise.resolve(pageResponse(html("Profile"), { marked: false })),
		});
		const page = loaded.dispatchFetch(
			fakeRequest("/profile", {
				mode: "navigate",
				headers: { "x-un-offline": "1" },
			})
		);
		await page.response;
		await page.idle();
		const payload = loaded.dispatchFetch(
			fakeRequest("/profile?_rsc=abc&x-un-offline=1", {
				headers: { rsc: "1", "x-un-offline": "1" },
			})
		);
		await payload.response;
		await payload.idle();
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([]);
	});

	test("a final answer that may not be stored takes the older copy out", async () => {
		const redirected = pageResponse(html("Moved"));
		Object.defineProperty(redirected, "redirected", { value: true });
		const answers: Record<string, () => Response> = {
			[`${TEST_ORIGIN}/library`]: () => redirected,
			[`${TEST_ORIGIN}/tools/gone`]: () =>
				pageResponse(html("Not found"), { status: 404 }),
			[`${TEST_ORIGIN}/tools/unmarked`]: () =>
				pageResponse(html("Unmarked"), { marked: false }),
			[`${TEST_ORIGIN}/tools/broken`]: () =>
				pageResponse(html("Server error"), { status: 500 }),
		};
		const loaded = loadServiceWorker({ fetch: tableFetch(answers) });
		const pages = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
		const at = { headers: { "x-un-cached-at": String(Date.now()) } };
		for (const key of Object.keys(answers)) {
			await pages.put(key, new Response("older copy", at));
		}
		for (const key of Object.keys(answers)) {
			const outcome = loaded.dispatchFetch(
				fakeRequest(key, { mode: "navigate" })
			);
			await outcome.response;
			await outcome.idle();
		}
		// Only the copy behind the 5xx answer stays: it is what the visitor got.
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([
			`${TEST_ORIGIN}/tools/broken`,
		]);
	});

	test("an API answer of 401 takes the stored answer out", async () => {
		const loaded = loadServiceWorker({
			api: TEST_API_ORIGIN,
			fetch: () => Promise.resolve(new Response("{}", { status: 401 })),
		});
		const data = await loaded.caches.open(loaded.api.CACHE_NAMES.data);
		await data.put(
			`${TEST_API_ORIGIN}/api/library`,
			new Response("[1]", { headers: { "x-un-cached-at": String(Date.now()) } })
		);
		const outcome = loaded.dispatchFetch(
			fakeRequest(`${TEST_API_ORIGIN}/api/library`)
		);
		expect((await outcome.response)?.status).toBe(401);
		await outcome.idle();
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.data)).toEqual([]);
	});

	test("an answer that was requested before a purge is not stored after it", async () => {
		let release: (response: Response) => void = () => undefined;
		const loaded = loadServiceWorker({
			fetch: (input) =>
				input === `${TEST_ORIGIN}/offline`
					? Promise.reject(new TypeError("offline"))
					: new Promise<Response>((resolve) => {
							release = resolve;
						}),
		});
		const outcome = loaded.dispatchFetch(
			fakeRequest("/library", { mode: "navigate" })
		);
		await loaded.dispatchMessage({ type: "un:purge-user" });
		release(pageResponse(html("Saved by the earlier user")));
		await outcome.response;
		await outcome.idle();
		expect(loaded.caches.urls(loaded.api.CACHE_NAMES.pages)).toEqual([]);
	});

	// Browser check run 2 found /news payloads in un-pages right after a
	// sign-in. This is that flow from start to end: what the signed-out visitor
	// had is gone, a prefetch that was under way is not kept, and a copy under
	// the same key afterwards is a new one, rendered for the signed-in user.
	test("sign-in and sign-out: no copy of the visitor before survives, the same key holds a new copy", async () => {
		let who = "signed-out";
		let releaseSlow: () => void = () => undefined;
		const payload = (visitor: string) =>
			new Response(`0:["rendered for ${visitor}"]`, {
				headers: {
					"content-type": "text/x-component",
					"cache-control": "private, no-store",
					"x-un-offline": "1",
				},
			});
		const loaded = loadServiceWorker({
			api: TEST_API_ORIGIN,
			fetch: (input) => {
				const target = new URL(typeof input === "string" ? input : input.url);
				if (target.pathname === "/offline") {
					return Promise.resolve(pageResponse(html("Offline")));
				}
				if (target.pathname === "/api/auth/sign-in/email") {
					who = "user-a";
					return Promise.resolve(jsonResponse({ token: "session-token" }));
				}
				if (target.pathname === "/api/auth/sign-out") {
					who = "signed-out";
					return Promise.resolve(jsonResponse({ success: true }));
				}
				if (target.pathname === "/api/library") {
					return Promise.resolve(jsonResponse({ savedBy: who }));
				}
				if (target.searchParams.get("_rsc") === "slow") {
					// The server rendered it for the visitor at the time of the request.
					const visitor = who;
					return new Promise<Response>((resolve) => {
						releaseSlow = () => resolve(payload(visitor));
					});
				}
				if (target.searchParams.has("_rsc")) {
					return Promise.resolve(payload(who));
				}
				return Promise.resolve(pageResponse(html(`News for ${who}`)));
			},
		});
		const { pages, data } = loaded.api.CACHE_NAMES;
		const offlineOnly = [`${TEST_ORIGIN}/offline`];
		const visit = async (
			path: string,
			init?: Parameters<typeof fakeRequest>[1]
		) => {
			const outcome = loaded.dispatchFetch(fakeRequest(path, init));
			await outcome.response;
			await outcome.idle();
		};
		const stored = async (name: string, key: string) =>
			(await loaded.caches.open(name)).match(key);
		const visitAll = async () => {
			await visit("/news", { mode: "navigate" });
			await visit("/news?_rsc=abc", { headers: { rsc: "1" } });
			await visit(`${TEST_API_ORIGIN}/api/library`);
		};
		const expectCopiesOf = async (visitor: string, since: number) => {
			const copies = [
				await stored(pages, `${TEST_ORIGIN}/news`),
				await stored(pages, `${TEST_ORIGIN}/news?_rsc=abc`),
				await stored(data, `${TEST_API_ORIGIN}/api/library`),
			];
			for (const copy of copies) {
				expect(await copy?.clone().text()).toContain(visitor);
				expect(
					Number(copy?.headers.get("x-un-cached-at"))
				).toBeGreaterThanOrEqual(since);
			}
		};

		// A signed-out visitor browses.
		const start = Date.now();
		await loaded.dispatchMessage({ type: "un:session", userId: null });
		await visitAll();
		await expectCopiesOf("signed-out", start);

		// A prefetch is still under way when the sign-in request passes.
		const slow = loaded.dispatchFetch(
			fakeRequest("/news?_rsc=slow", { headers: { rsc: "1" } })
		);
		const signIn = loaded.dispatchFetch(
			fakeRequest(`${TEST_API_ORIGIN}/api/auth/sign-in/email`, {
				method: "POST",
			})
		);
		await signIn.response;
		await signIn.idle();
		expect(loaded.caches.urls(pages)).toEqual(offlineOnly);
		expect(loaded.caches.urls(data)).toEqual([]);
		releaseSlow();
		expect(await (await slow.response)?.text()).toContain("signed-out");
		await slow.idle();
		expect(loaded.caches.urls(pages)).toEqual(offlineOnly);

		// The next page reports the new user and loads the same URLs again.
		// The copies below must carry a later time than every copy before.
		const signedInAt = await nextMillisecond();
		await loaded.dispatchMessage({ type: "un:session", userId: "user-a" });
		expect(loaded.caches.urls(pages)).toEqual(offlineOnly);
		await visitAll();
		await expectCopiesOf("user-a", signedInAt);

		// Sign-out: the copies of user-a are gone the same way.
		const slowAgain = loaded.dispatchFetch(
			fakeRequest("/news?_rsc=slow", { headers: { rsc: "1" } })
		);
		const signOut = loaded.dispatchFetch(
			fakeRequest(`${TEST_API_ORIGIN}/api/auth/sign-out`, { method: "POST" })
		);
		await signOut.response;
		await signOut.idle();
		expect(loaded.caches.urls(pages)).toEqual(offlineOnly);
		expect(loaded.caches.urls(data)).toEqual([]);
		expect(loaded.deletedDatabases).toContain("un-outbox");
		releaseSlow();
		expect(await (await slowAgain.response)?.text()).toContain("user-a");
		await slowAgain.idle();
		expect(loaded.caches.urls(pages)).toEqual(offlineOnly);
		await loaded.dispatchMessage({ type: "un:session", userId: null });
		expect(loaded.caches.urls(pages)).toEqual(offlineOnly);
		// The copy of /offline itself was fetched without cookies each time.
		expect(
			await (await stored(pages, `${TEST_ORIGIN}/offline`))?.text()
		).toContain("Offline");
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
			'<img src="/_next/image?url=x"><a href="/tools">x</a><script src="https://cdn.test/x.js"></script>';
		expect(api.extractAssetUrls(page, TEST_ORIGIN).sort()).toEqual([
			`${TEST_ORIGIN}/_next/static/chunks/app/tools/page-3.js`,
			`${TEST_ORIGIN}/_next/static/chunks/main-2.js`,
			`${TEST_ORIGIN}/_next/static/css/a1.css`,
			`${TEST_ORIGIN}/_next/static/media/font.woff2`,
		]);
	});

	test("the cache key of a page drops the fragment and keeps the query", () => {
		expect(api.pageKey(new URL(`${TEST_ORIGIN}/tools?category=ai#top`))).toBe(
			`${TEST_ORIGIN}/tools?category=ai`
		);
	});
});
