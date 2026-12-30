// Test harness: loads public/sw.js and its parts into functions with a fake
// `self`, a fake `caches`, a fake `fetch` and a fake `indexedDB`. No browser
// is needed.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const TEST_ORIGIN = "https://app.test";
export const TEST_API_ORIGIN = "https://api.test";

/** The alerts part. The worker also installs without it. */
const ALERTS_PART = "/sw-push.js";

/** Timers of the worker run this many times faster in the tests. */
const TIME_SCALE = 100;

type FetchInput = string | { url: string };
export type FakeFetch = (
	input: FetchInput,
	init?: Record<string, unknown>
) => Promise<Response>;

export interface TrimEntry {
	cachedAt: number;
	key: string;
	saved?: boolean;
}

export interface RequestInfo {
	destination?: string;
	method: string;
	mode?: string;
	range?: boolean;
	rsc?: boolean;
	url: string;
}

export interface WorkerApi {
	AUTH_PURGE_PATHS: string[];
	applySession(userId: unknown): Promise<boolean>;
	CACHE_NAMES: Record<"static" | "images" | "pages" | "data" | "meta", string>;
	CURRENT_CACHES: string[];
	classifyRequest(
		info: RequestInfo,
		config: { origin: string; apiOrigin: string | null }
	): string;
	config: { origin: string; apiOrigin: string | null };
	DATA_PATHS: string[];
	extractAssetUrls(html: string, origin: string): string[];
	extractTitle(html: string): string;
	getUserEpoch(): number;
	hashUserId(userId: string | null): Promise<string>;
	isAuthPurgeTrigger(url: URL, method?: string): boolean;
	isDataPath(pathname: string): boolean;
	isFresh(cachedAt: number, maxAgeMs: number, now: number): boolean;
	isNeverCache(url: URL): boolean;
	isStorablePage(response: unknown): boolean;
	isStorableResponse(response: unknown): boolean;
	isValidUserId(userId: unknown): boolean;
	LIMITS: Record<
		"static" | "images" | "documents" | "saved" | "rsc" | "data",
		{ maxEntries: number; maxAgeMs: number }
	>;
	limitWarmItems(items: unknown): { kind: string; url: string }[];
	NEVER_CACHE_PATHS: string[];
	NEVER_CACHE_QUERY_WORDS: string[];
	normalizePath(pathname: string): string;
	obsoleteCacheNames(names: string[]): string[];
	pageKey(url: URL): string;
	parseApiOrigin(value: string | null, selfOrigin: string): string | null;
	planTrim(cacheName: string, entries: TrimEntry[], now: number): string[];
	requestPurge(reason: string): Promise<boolean>;
	selectForTrim(
		entries: TrimEntry[],
		limits: { maxEntries: number; maxAgeMs: number },
		now: number
	): string[];
	trimCache(cacheName: string): Promise<number>;
	USER_CACHES: string[];
	USER_DATABASES: string[];
	VERSION: string;
	WARM_LIMITS: Record<string, number>;
	warm(items: unknown): Promise<number>;
}

function keyOf(key: FetchInput): string {
	const raw = typeof key === "string" ? key : key.url;
	return new URL(raw, TEST_ORIGIN).href;
}

export class FakeCache {
	readonly entries = new Map<string, Response>();

	match(key: FetchInput): Promise<Response | undefined> {
		return Promise.resolve(this.entries.get(keyOf(key))?.clone());
	}

	put(key: FetchInput, response: Response): Promise<void> {
		this.entries.set(keyOf(key), response);
		return Promise.resolve();
	}

	delete(key: FetchInput): Promise<boolean> {
		return Promise.resolve(this.entries.delete(keyOf(key)));
	}

	keys(): Promise<{ url: string }[]> {
		return Promise.resolve([...this.entries.keys()].map((url) => ({ url })));
	}
}

export class FakeCacheStorage {
	readonly stores = new Map<string, FakeCache>();
	/** Every cache name that was opened or deleted, in order. */
	readonly log: string[] = [];

	open(name: string): Promise<FakeCache> {
		this.log.push(`open:${name}`);
		let cache = this.stores.get(name);
		if (!cache) {
			cache = new FakeCache();
			this.stores.set(name, cache);
		}
		return Promise.resolve(cache);
	}

	delete(name: string): Promise<boolean> {
		this.log.push(`delete:${name}`);
		return Promise.resolve(this.stores.delete(name));
	}

	keys(): Promise<string[]> {
		return Promise.resolve([...this.stores.keys()]);
	}

	/** URLs held by one cache, for assertions. */
	urls(name: string): string[] {
		return [...(this.stores.get(name)?.entries.keys() ?? [])];
	}
}

export interface FakeRequest {
	destination: string;
	headers: Headers;
	method: string;
	mode: string;
	url: string;
}

export function fakeRequest(
	url: string,
	init: {
		method?: string;
		mode?: string;
		destination?: string;
		headers?: Record<string, string>;
	} = {}
): FakeRequest {
	return {
		url: new URL(url, TEST_ORIGIN).href,
		method: init.method ?? "GET",
		mode: init.mode ?? "cors",
		destination: init.destination ?? "",
		headers: new Headers(init.headers),
	};
}

export interface FetchOutcome {
	/** True when the worker answered the request itself. */
	handled: boolean;
	/** Resolves once all background work of the event is done. */
	idle: () => Promise<void>;
	/** The answer the worker gave, when it answered. */
	response: Promise<Response> | null;
}

type Listener = (event: unknown) => void;

export interface LoadedWorker {
	api: WorkerApi;
	caches: FakeCacheStorage;
	claimed: () => boolean;
	deletedDatabases: string[];
	dispatchFetch: (
		request: FakeRequest,
		preload?: Promise<Response | undefined>
	) => FetchOutcome;
	dispatchLifecycle: (type: "install" | "activate") => Promise<void>;
	dispatchMessage: (
		data: unknown,
		origin?: string
	) => Promise<{ reply: unknown }>;
	fetchLog: string[];
	/** The addresses of the parts the worker loaded, in order. */
	parts: string[];
	posted: unknown[];
	preloadEnabled: () => boolean;
	skippedWaiting: () => boolean;
}

/** The text of one file in public/, by its address. */
export function publicFile(address: string): string {
	const { pathname } = new URL(address, TEST_ORIGIN);
	return readFileSync(
		join(import.meta.dirname, "../../../public", pathname),
		"utf8"
	);
}

export function loadServiceWorker(
	options: {
		api?: string;
		fetch?: FakeFetch;
		/** Loads the alerts part; left out, nothing is loaded for it. */
		importScripts?: (url: string) => void;
		/** The address of a part that can not be loaded. */
		missing?: string;
	} = {}
): LoadedWorker {
	const listeners = new Map<string, Listener>();
	const caches = new FakeCacheStorage();
	const posted: unknown[] = [];
	const deletedDatabases: string[] = [];
	const fetchLog: string[] = [];
	const parts: string[] = [];
	let claimed = false;
	let preloadEnabled = false;
	let skippedWaiting = false;

	const query = options.api ? `?api=${encodeURIComponent(options.api)}` : "";
	const self: Record<string, unknown> = {
		location: { href: `${TEST_ORIGIN}/sw.js${query}` },
		addEventListener: (type: string, listener: Listener) => {
			listeners.set(type, listener);
		},
		clients: {
			matchAll: () =>
				Promise.resolve([
					{ postMessage: (message: unknown) => posted.push(message) },
				]),
			claim: () => {
				claimed = true;
				return Promise.resolve();
			},
		},
		registration: {
			navigationPreload: {
				enable: () => {
					preloadEnabled = true;
					return Promise.resolve();
				},
			},
		},
		skipWaiting: () => {
			skippedWaiting = true;
		},
		importScripts: (...addresses: string[]) => {
			for (const address of addresses) {
				if (address === ALERTS_PART) {
					options.importScripts?.(address);
				} else {
					parts.push(address);
					run(address);
				}
			}
		},
	};

	const indexedDB = {
		deleteDatabase(name: string) {
			deletedDatabases.push(name);
			const request: { onsuccess?: () => void; onerror?: () => void } = {};
			queueMicrotask(() => request.onsuccess?.());
			return request;
		},
	};

	const userFetch: FakeFetch =
		options.fetch ?? (() => Promise.reject(new TypeError("offline")));
	const fetchImpl: FakeFetch = (input, init) => {
		fetchLog.push(keyOf(input));
		return userFetch(input, init);
	};

	const fastTimeout = (callback: () => void, ms: number) =>
		setTimeout(callback, ms / TIME_SCALE);

	// The worker files are trusted repository code, loaded as text on purpose.
	function run(address: string) {
		if (options.missing && address.startsWith(options.missing)) {
			throw new Error("NetworkError");
		}
		const script = new Function(
			"self",
			"caches",
			"fetch",
			"indexedDB",
			"setTimeout",
			publicFile(address)
		);
		script(self, caches, fetchImpl, indexedDB, fastTimeout);
	}
	run("/sw.js");

	function listener(type: string): Listener {
		const found = listeners.get(type);
		if (!found) {
			throw new Error(`The worker has no ${type} listener`);
		}
		return found;
	}

	function dispatchFetch(
		request: FakeRequest,
		preload: Promise<Response | undefined> = Promise.resolve(undefined)
	): FetchOutcome {
		const pending: Promise<unknown>[] = [];
		let response: Promise<Response> | null = null;
		listener("fetch")({
			request,
			preloadResponse: preload,
			respondWith: (answer: Promise<Response> | Response) => {
				response = Promise.resolve(answer);
				// A rejected answer is a failed fetch for the page, not a test error.
				response.catch(() => undefined);
			},
			waitUntil: (work: Promise<unknown>) => {
				pending.push(work);
			},
		});
		return {
			handled: response !== null,
			response,
			idle: async () => {
				let seen = 0;
				while (seen < pending.length) {
					seen = pending.length;
					await Promise.allSettled(pending);
				}
			},
		};
	}

	async function dispatchMessage(
		data: unknown,
		origin = TEST_ORIGIN
	): Promise<{ reply: unknown }> {
		const pending: Promise<unknown>[] = [];
		let reply: unknown;
		listener("message")({
			data,
			origin,
			ports: [
				{
					postMessage: (message: unknown) => {
						reply = message;
					},
				},
			],
			waitUntil: (work: Promise<unknown>) => {
				pending.push(work);
			},
		});
		await Promise.allSettled(pending);
		return { reply };
	}

	async function dispatchLifecycle(type: "install" | "activate") {
		const pending: Promise<unknown>[] = [];
		listener(type)({
			waitUntil: (work: Promise<unknown>) => {
				pending.push(work);
			},
		});
		await Promise.all(pending);
	}

	return {
		api: self.__unServiceWorker as WorkerApi,
		caches,
		claimed: () => claimed,
		deletedDatabases,
		dispatchFetch,
		dispatchLifecycle,
		dispatchMessage,
		fetchLog,
		parts,
		posted,
		preloadEnabled: () => preloadEnabled,
		skippedWaiting: () => skippedWaiting,
	};
}

/** A page answer as the app server sends it: private, with the marker. */
/** A small page with this title. */
export function html(title: string, extra = ""): string {
	return `<!doctype html><html><head><title>${title}</title>${extra}</head><body>${title}</body></html>`;
}

export function pageResponse(
	html: string,
	init: { marked?: boolean; status?: number } = {}
): Response {
	const headers = new Headers({
		"content-type": "text/html; charset=utf-8",
		"cache-control": "private, no-cache, no-store, max-age=0, must-revalidate",
	});
	if (init.marked !== false) {
		headers.set("x-un-offline", "1");
	}
	return new Response(html, { status: init.status ?? 200, headers });
}

export function jsonResponse(
	body: unknown,
	headers: Record<string, string> = {}
): Response {
	return new Response(JSON.stringify(body), {
		status: 200,
		headers: { "content-type": "application/json", ...headers },
	});
}
