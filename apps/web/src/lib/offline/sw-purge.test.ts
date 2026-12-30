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

const SHA256_HEX = /^[0-9a-f]{64}$/;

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
});
