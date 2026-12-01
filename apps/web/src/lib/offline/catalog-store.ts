/**
 * Storage and refresh of the catalog copy (see catalog.ts for the rules).
 *
 * The copy lives in the IndexedDB database un-catalog. It is public data, the
 * same for every visitor, fetched without cookies, so it is not part of the
 * purge on sign-in and sign-out. The kill switch deletes it.
 */
import {
	CATALOG_INDEX_PATH,
	CATALOG_MAX_CHARS,
	type CatalogCopy,
	parseCatalogIndex,
	shouldRefreshCatalog,
} from "./catalog";
import { apiOriginOf, CATALOG_DATABASE } from "./config";

const STORE = "copy";
const KEY = "index";
const IDLE_DELAY_MS = 4000;
const FETCH_TIMEOUT_MS = 30_000;

export type RefreshResult = "failed" | "fresh" | "skipped" | "updated";

export interface CatalogStore {
	read(): Promise<CatalogCopy | null>;
	write(copy: CatalogCopy): Promise<void>;
}

function openDatabase(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(CATALOG_DATABASE, 1);
		request.onupgradeneeded = () => {
			request.result.createObjectStore(STORE);
		};
		request.onerror = () => reject(request.error);
		request.onblocked = () => reject(new Error("catalog copy is blocked"));
		request.onsuccess = () => {
			const db = request.result;
			db.onversionchange = () => db.close();
			resolve(db);
		};
	});
}

async function withStore<T>(
	mode: IDBTransactionMode,
	run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
	const db = await openDatabase();
	try {
		return await new Promise<T>((resolve, reject) => {
			const tx = db.transaction(STORE, mode);
			const request = run(tx.objectStore(STORE));
			tx.oncomplete = () => resolve(request.result);
			tx.onerror = () => reject(tx.error);
			tx.onabort = () => reject(tx.error);
		});
	} finally {
		db.close();
	}
}

function isCopy(value: unknown): value is CatalogCopy {
	if (!value || typeof value !== "object") {
		return false;
	}
	const copy = value as { index?: { entries?: unknown; news?: unknown } };
	return (
		typeof (value as { savedAt?: unknown }).savedAt === "number" &&
		Array.isArray(copy.index?.entries) &&
		Array.isArray(copy.index?.news)
	);
}

async function databaseExists(): Promise<boolean> {
	if (!indexedDB.databases) {
		return true;
	}
	const list = await indexedDB.databases();
	return list.some((db) => db.name === CATALOG_DATABASE);
}

export const browserCatalogStore: CatalogStore = {
	async read() {
		if (typeof indexedDB === "undefined") {
			return null;
		}
		// Do not create the database only to find it empty.
		if (!(await databaseExists())) {
			return null;
		}
		const value = await withStore<unknown>("readonly", (store) =>
			store.get(KEY)
		);
		return isCopy(value) ? value : null;
	},
	async write(copy) {
		await withStore("readwrite", (store) => store.put(copy, KEY));
	},
};

let memo: Promise<CatalogCopy | null> | null = null;
const listeners = new Set<() => void>();

/** The copy on this device, read once and shared. Null when there is none. */
export function readCatalogCopy(): Promise<CatalogCopy | null> {
	memo ??= browserCatalogStore.read().catch(() => null);
	return memo;
}

/** Called when a new copy was stored. Returns the unsubscribe function. */
export function subscribeCatalogCopy(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export interface RefreshDeps {
	fetchText: (url: string) => Promise<string | null>;
	now: () => number;
	online: boolean;
	saveData: boolean;
	store: CatalogStore;
}

/**
 * Fetches a new copy when the one on the device is missing or older than a
 * day. Keeps the old copy when anything about the answer is wrong. Never
 * rejects.
 */
export async function refreshCatalogWith(
	apiUrl: string | null | undefined,
	deps: RefreshDeps
): Promise<RefreshResult> {
	try {
		const origin = apiOriginOf(apiUrl);
		if (!origin) {
			return "skipped";
		}
		const current = await deps.store.read().catch(() => null);
		const due = shouldRefreshCatalog({
			now: deps.now(),
			online: deps.online,
			saveData: deps.saveData,
			savedAt: current?.savedAt ?? null,
		});
		if (!due) {
			return current ? "fresh" : "skipped";
		}
		const body = await deps.fetchText(`${origin}${CATALOG_INDEX_PATH}`);
		if (body === null || body.length > CATALOG_MAX_CHARS) {
			return "failed";
		}
		const index = parseCatalogIndex(JSON.parse(body));
		if (!index || index.entries.length === 0) {
			return "failed";
		}
		await deps.store.write({ index, savedAt: deps.now() });
		return "updated";
	} catch {
		return "failed";
	}
}

/**
 * The request carries no cookies and no referrer, so the answer can not hold
 * anything about the visitor. Null for every answer that is not a plain 200.
 */
async function fetchPublicText(url: string): Promise<string | null> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
	try {
		const response = await fetch(url, {
			credentials: "omit",
			referrerPolicy: "no-referrer",
			signal: controller.signal,
		});
		if (response.status !== 200) {
			return null;
		}
		return await response.text();
	} finally {
		clearTimeout(timer);
	}
}

function saveDataIsOn(): boolean {
	const connection = (
		navigator as Navigator & { connection?: { saveData?: boolean } }
	).connection;
	return connection?.saveData === true;
}

let running = false;

/** One run at a time. Resolves to what happened. Never rejects. */
export async function refreshCatalog(
	apiUrl: string | null | undefined
): Promise<RefreshResult> {
	if (running || typeof indexedDB === "undefined") {
		return "skipped";
	}
	running = true;
	try {
		const result = await refreshCatalogWith(apiUrl, {
			fetchText: fetchPublicText,
			now: Date.now,
			online: navigator.onLine,
			saveData: saveDataIsOn(),
			store: browserCatalogStore,
		});
		if (result === "updated") {
			memo = null;
			for (const listener of listeners) {
				listener();
			}
		}
		return result;
	} finally {
		running = false;
	}
}

/** Starts the refresh when the browser is idle. Returns the cancel function. */
export function refreshCatalogWhenIdle(
	apiUrl: string | null | undefined
): () => void {
	if (typeof window === "undefined") {
		return () => undefined;
	}
	const timer = window.setTimeout(() => {
		const idle = (
			window as Window & { requestIdleCallback?: (run: () => void) => number }
		).requestIdleCallback;
		const run = () => {
			refreshCatalog(apiUrl).catch(() => undefined);
		};
		if (idle) {
			idle(run);
		} else {
			run();
		}
	}, IDLE_DELAY_MS);
	return () => window.clearTimeout(timer);
}

/** The kill switch: leave no copy behind. */
export function deleteCatalogCopy(): void {
	memo = null;
	try {
		if (typeof indexedDB !== "undefined") {
			indexedDB.deleteDatabase(CATALOG_DATABASE);
		}
	} catch {
		// No storage: nothing to delete.
	}
}
