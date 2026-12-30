import { describe, expect, test } from "bun:test";
import { nextMillisecond, tableFetch } from "./sw.fixtures";
import {
	fakeRequest,
	html,
	jsonResponse,
	loadServiceWorker,
	pageResponse,
	TEST_API_ORIGIN,
	TEST_ORIGIN,
} from "./sw-harness";

describe("purge of the user scoped data", () => {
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
