// The storage of the browser can fail, or not answer at all. A page load still
// has to end then, and the page has to get its scripts and pictures.
import { describe, expect, test } from "bun:test";
import {
	type FakeCache,
	fakeRequest,
	html,
	type LoadedWorker,
	loadServiceWorker,
	pageResponse,
	TEST_API_ORIGIN,
	TEST_ORIGIN,
} from "./sw-harness";

const SCRIPT = `${TEST_ORIGIN}/_next/static/chunks/main.js`;
const PICTURE = `${TEST_ORIGIN}/logo.png`;

function online(): LoadedWorker {
	return loadServiceWorker({
		fetch: () => Promise.resolve(new Response("from the network")),
	});
}

function answerOf(loaded: LoadedWorker, url: string, destination: string) {
	const outcome = loaded.dispatchFetch(fakeRequest(url, { destination }));
	expect(outcome.handled).toBe(true);
	return outcome.response;
}

describe("a storage that does not answer", () => {
	for (const [url, destination] of [
		[SCRIPT, "script"],
		[PICTURE, "image"],
	] as const) {
		test(`a ${destination} comes from the network`, async () => {
			const loaded = online();
			loaded.caches.open = () => new Promise<FakeCache>(() => undefined);
			const response = await answerOf(loaded, url, destination);
			expect(await response?.text()).toBe("from the network");
		});

		test(`a ${destination} comes from the network when the read fails`, async () => {
			const loaded = online();
			loaded.caches.open = () => Promise.reject(new Error("storage is broken"));
			const response = await answerOf(loaded, url, destination);
			expect(await response?.text()).toBe("from the network");
		});
	}

	test("without a network a copy that comes late is used", async () => {
		let storageAnswers: () => void = () => undefined;
		const loaded = loadServiceWorker({
			fetch: () => {
				// Only now, after the worker gave up waiting for it.
				storageAnswers();
				return Promise.reject(new TypeError("offline"));
			},
		});
		const cache = await loaded.caches.open(loaded.api.CACHE_NAMES.static);
		await cache.put(
			SCRIPT,
			new Response("stored", {
				headers: { "x-un-cached-at": String(Date.now()) },
			})
		);
		loaded.caches.open = () =>
			new Promise<FakeCache>((resolve) => {
				storageAnswers = () => resolve(cache);
			});
		const response = await answerOf(loaded, SCRIPT, "script");
		expect(await response?.text()).toBe("stored");
	});

	test("without a network and without a copy the request fails", async () => {
		const loaded = loadServiceWorker();
		loaded.caches.open = () => new Promise<FakeCache>(() => undefined);
		await expect(answerOf(loaded, SCRIPT, "script")).rejects.toThrow("offline");
	});
});

type Fetch = () => Promise<Response>;

/** The timers of the worker run 100 times faster here: 60 ms are 6 seconds. */
const SLOW_SERVER_MS = 60;
/** More than a script waits for the storage, less than a page does. */
const SLOW_STORAGE_MS = 15;

const noNetwork: Fetch = () => Promise.reject(new TypeError("offline"));
const noAnswer: Fetch = () => new Promise(() => undefined);
const failing: Fetch = () =>
	Promise.resolve(pageResponse(html("Server error"), { status: 502 }));

function late(answer: Fetch): Fetch {
	return () =>
		new Promise((resolve) => {
			setTimeout(() => resolve(answer()), SLOW_SERVER_MS);
		});
}

async function openPage(loaded: LoadedWorker, path = "/tools") {
	const request = fakeRequest(path, { mode: "navigate" });
	const response = await loaded.dispatchFetch(request).response;
	return { status: response?.status, text: await response?.text() };
}

describe("a page load while the storage does not answer", () => {
	const storages = {
		"never answers": () => new Promise<FakeCache>(() => undefined),
		fails: () => Promise.reject(new Error("storage is broken")),
	};
	for (const [name, open] of Object.entries(storages)) {
		const load = (fetch: Fetch) => {
			const loaded = loadServiceWorker({ api: TEST_API_ORIGIN, fetch });
			loaded.caches.open = open;
			return loaded;
		};

		test(`${name}, no network: the built-in offline page`, async () => {
			const page = await openPage(load(noNetwork));
			expect(page.status).toBe(503);
			expect(page.text).toContain("You're offline");
		});

		test(`${name}, no network: /offline is the built-in page`, async () => {
			const page = await openPage(load(noNetwork), "/offline");
			expect(page.text).toContain("You're offline");
		});

		test(`${name}, slow server: the late answer`, async () => {
			const fresh: Fetch = () => Promise.resolve(pageResponse(html("Fresh")));
			const page = await openPage(load(late(fresh)));
			expect(page.status).toBe(200);
			expect(page.text).toContain("Fresh");
		});

		test(`${name}, a server that is slow and then gone`, async () => {
			const page = await openPage(load(late(noNetwork)));
			expect(page.text).toContain("You're offline");
		});

		test(`${name}, server error: the answer of the server`, async () => {
			const page = await openPage(load(failing));
			expect(page.status).toBe(502);
			expect(page.text).toContain("Server error");
		});

		test(`${name}, no network: a data request fails`, async () => {
			const request = answerOf(
				load(noNetwork),
				`${TEST_API_ORIGIN}/api/news`,
				""
			);
			await expect(request).rejects.toThrow("offline");
		});
	}
});

describe("a page load while the storage is slow", () => {
	async function withSavedPage(fetch: Fetch, path = "/tools") {
		const loaded = loadServiceWorker({ fetch });
		const cache = await loaded.caches.open(loaded.api.CACHE_NAMES.pages);
		await cache.put(
			path,
			new Response(html("Stored"), {
				headers: { "x-un-cached-at": String(Date.now()) },
			})
		);
		loaded.caches.open = () =>
			new Promise<FakeCache>((resolve) => {
				setTimeout(() => resolve(cache), SLOW_STORAGE_MS);
			});
		return loaded;
	}

	for (const [name, fetch] of [
		["without a network", noNetwork],
		["when the server does not answer", noAnswer],
		["when the server has an error", failing],
	] as const) {
		test(`a saved page opens ${name}`, async () => {
			const page = await openPage(await withSavedPage(fetch));
			expect(page.text).toContain("Stored");
		});
	}

	test("the stored /offline page opens without a network", async () => {
		const loaded = await withSavedPage(noNetwork, "/offline");
		expect((await openPage(loaded, "/offline")).text).toContain("Stored");
	});
});
