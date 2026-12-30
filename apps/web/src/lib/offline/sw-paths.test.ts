import { describe, expect, test } from "bun:test";
import { url } from "./sw.fixtures";
import { loadServiceWorker, TEST_API_ORIGIN, TEST_ORIGIN } from "./sw-harness";

const config = { origin: TEST_ORIGIN, apiOrigin: TEST_API_ORIGIN };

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
