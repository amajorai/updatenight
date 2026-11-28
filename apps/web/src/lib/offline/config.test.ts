import { describe, expect, test } from "bun:test";
import {
	apiOriginOf,
	CACHE_PREFIX,
	DATA_CACHE,
	HEADER_CACHED_AT,
	HEADER_TITLE,
	isOfflineSwitchedOff,
	OFFLINE_PATH,
	OUTBOX_DATABASE,
	PAGES_CACHE,
	SW_VERSION,
	serviceWorkerUrl,
	shouldRegister,
	USER_CACHES,
} from "./config";
import { loadServiceWorker, TEST_ORIGIN } from "./sw-harness";

describe("names shared with the worker", () => {
	const { api } = loadServiceWorker();

	test("version and cache names are the ones of public/sw.js", () => {
		expect(SW_VERSION).toBe(api.VERSION);
		expect(PAGES_CACHE).toBe(api.CACHE_NAMES.pages);
		expect(DATA_CACHE).toBe(api.CACHE_NAMES.data);
		expect([...USER_CACHES]).toEqual(api.USER_CACHES);
		expect(api.USER_DATABASES).toEqual([OUTBOX_DATABASE]);
		for (const name of api.CURRENT_CACHES) {
			expect(name.startsWith(CACHE_PREFIX)).toBe(true);
		}
	});

	test("the page reads the headers the worker writes", async () => {
		const loaded = loadServiceWorker({
			fetch: () =>
				Promise.resolve(
					new Response("<html><title>Offline</title></html>", {
						headers: {
							"content-type": "text/html",
							"cache-control": "private, no-store",
							"x-un-offline": "1",
						},
					})
				),
		});
		await loaded.dispatchLifecycle("install");
		const cache = await loaded.caches.open(PAGES_CACHE);
		const stored = await cache.match(`${TEST_ORIGIN}${OFFLINE_PATH}`);
		expect(stored?.headers.get(HEADER_TITLE)).toBe("Offline");
		expect(Number(stored?.headers.get(HEADER_CACHED_AT))).toBeGreaterThan(0);
	});
});

describe("kill switch", () => {
	test("only the value 0 switches offline support off", () => {
		expect(isOfflineSwitchedOff("0")).toBe(true);
		for (const value of [undefined, null, "", "1", "false", "off", " 0"]) {
			expect(isOfflineSwitchedOff(value)).toBe(false);
		}
	});

	test("the worker is registered in a production build only", () => {
		const base = { enabled: true, hasServiceWorker: true };
		expect(shouldRegister({ ...base, nodeEnv: "production" })).toBe(true);
		expect(shouldRegister({ ...base, nodeEnv: "development" })).toBe(false);
		expect(shouldRegister({ ...base, nodeEnv: "test" })).toBe(false);
		expect(shouldRegister({ ...base, nodeEnv: undefined })).toBe(false);
		expect(
			shouldRegister({ ...base, enabled: false, nodeEnv: "production" })
		).toBe(false);
		expect(
			shouldRegister({
				...base,
				hasServiceWorker: false,
				nodeEnv: "production",
			})
		).toBe(false);
	});
});

describe("registration URL", () => {
	test("carries the origin of the API host and nothing else of its URL", () => {
		expect(serviceWorkerUrl("https://api.updatenight.com")).toBe(
			"/sw.js?api=https%3A%2F%2Fapi.updatenight.com"
		);
		expect(serviceWorkerUrl("https://api.updatenight.com/v1?key=secret")).toBe(
			"/sw.js?api=https%3A%2F%2Fapi.updatenight.com"
		);
		expect(serviceWorkerUrl("http://localhost:3141")).toBe(
			"/sw.js?api=http%3A%2F%2Flocalhost%3A3141"
		);
	});

	test("no API origin when the value is missing or not a URL", () => {
		for (const value of [undefined, null, "", "not a url", "javascript:1"]) {
			expect(apiOriginOf(value)).toBeNull();
			expect(serviceWorkerUrl(value)).toBe("/sw.js");
		}
	});

	test("the worker accepts what the page sends", () => {
		const { api } = loadServiceWorker();
		const sent = new URL(
			serviceWorkerUrl("https://api.updatenight.com/x"),
			TEST_ORIGIN
		).searchParams.get("api");
		expect(api.parseApiOrigin(sent, TEST_ORIGIN)).toBe(
			"https://api.updatenight.com"
		);
	});
});
