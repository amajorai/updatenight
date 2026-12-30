// The storage of the browser can fail, or not answer at all. The page still
// has to get its scripts and pictures then: from the network.
import { describe, expect, test } from "bun:test";
import {
	type FakeCache,
	fakeRequest,
	type LoadedWorker,
	loadServiceWorker,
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
