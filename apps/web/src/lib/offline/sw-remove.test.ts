import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG_DATABASE, OUTBOX_DATABASE } from "./config";

// Loads public/sw-remove.js with a fake worker scope and checks what it does.
// The real browser run (old worker replaced, registration gone, caches empty)
// is recorded in the cutover notes; this guards the file between runs.

const SOURCE = readFileSync(
	join(import.meta.dirname, "../../../public/sw-remove.js"),
	"utf8"
);

type Listener = (event: {
	waitUntil: (work: Promise<unknown>) => void;
}) => void;

function loadWorker() {
	const listeners = new Map<string, Listener>();
	const log: string[] = [];
	const cacheNames = ["un-pages-v1", "un-static-v1", "other"];
	const self = {
		addEventListener: (type: string, listener: Listener) => {
			listeners.set(type, listener);
		},
		skipWaiting: () => {
			log.push("skipWaiting");
			return Promise.resolve();
		},
		registration: {
			unregister: () => {
				log.push("unregister");
				return Promise.resolve(true);
			},
		},
		clients: {
			matchAll: () =>
				Promise.resolve([
					{
						url: "https://app.updatenight.com/tools/bun",
						navigate: (url: string) => {
							log.push(`navigate ${url}`);
							return Promise.resolve(null);
						},
					},
				]),
		},
	};
	const caches = {
		keys: () => Promise.resolve([...cacheNames]),
		delete: (name: string) => {
			log.push(`cache ${name}`);
			cacheNames.splice(cacheNames.indexOf(name), 1);
			return Promise.resolve(true);
		},
	};
	const indexedDB = {
		deleteDatabase: (name: string) => {
			log.push(`database ${name}`);
			const request: { onsuccess?: () => void } = {};
			queueMicrotask(() => request.onsuccess?.());
			return request;
		},
	};
	new Function("self", "caches", "indexedDB", SOURCE)(self, caches, indexedDB);

	async function fire(type: string): Promise<void> {
		const work: Promise<unknown>[] = [];
		listeners.get(type)?.({ waitUntil: (promise) => work.push(promise) });
		await Promise.all(work);
	}
	return { cacheNames, fire, listeners, log };
}

describe("the self-removing service worker", () => {
	test("has no fetch handler, so every request goes to the network", () => {
		const worker = loadWorker();
		expect([...worker.listeners.keys()].sort()).toEqual([
			"activate",
			"install",
		]);
	});

	test("takes over at once when it is installed", async () => {
		const worker = loadWorker();
		await worker.fire("install");
		expect(worker.log).toEqual(["skipWaiting"]);
	});

	test("deletes every cache and the offline databases, unregisters, and reloads the pages", async () => {
		const worker = loadWorker();
		await worker.fire("activate");
		expect(worker.cacheNames).toEqual([]);
		expect(worker.log).toEqual([
			"cache un-pages-v1",
			"cache un-static-v1",
			"cache other",
			`database ${OUTBOX_DATABASE}`,
			`database ${CATALOG_DATABASE}`,
			"unregister",
			"navigate https://app.updatenight.com/tools/bun",
		]);
	});
});
