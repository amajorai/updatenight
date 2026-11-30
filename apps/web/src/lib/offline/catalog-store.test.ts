import { describe, expect, test } from "bun:test";
import {
	CATALOG_INDEX_VERSION,
	CATALOG_MAX_CHARS,
	CATALOG_REFRESH_MS,
	type CatalogCopy,
} from "./catalog";
import {
	type CatalogStore,
	type RefreshDeps,
	refreshCatalogWith,
} from "./catalog-store";
import { CATALOG_DATABASE, OUTBOX_DATABASE } from "./config";
import { loadServiceWorker } from "./sw-harness";

const NOW = 1_800_000_000_000;
const API = "https://api.test";

function answer(names: string[]): string {
	return JSON.stringify({
		entries: names.map((name) => ({
			categories: [],
			id: `id-${name}`,
			kind: "tool",
			name,
			pricing: "free",
			slug: name.toLowerCase(),
			tagline: "",
			tags: [],
		})),
		generatedAt: new Date(NOW).toISOString(),
		news: [],
		truncated: false,
		version: CATALOG_INDEX_VERSION,
	});
}

function setup(options: {
	body?: string | null;
	copy?: CatalogCopy | null;
	online?: boolean;
	saveData?: boolean;
}) {
	const fetched: string[] = [];
	let stored: CatalogCopy | null = options.copy ?? null;
	const store: CatalogStore = {
		read: () => Promise.resolve(stored),
		write: (copy) => {
			stored = copy;
			return Promise.resolve();
		},
	};
	const deps: RefreshDeps = {
		fetchText: (url) => {
			fetched.push(url);
			return Promise.resolve(
				options.body === undefined ? answer(["Alpha"]) : options.body
			);
		},
		now: () => NOW,
		online: options.online ?? true,
		saveData: options.saveData ?? false,
		store,
	};
	return { deps, fetched, stored: () => stored };
}

const oldCopy = (age: number): CatalogCopy => ({
	index: { entries: [], generatedAt: "", news: [] },
	savedAt: NOW - age,
});

describe("refresh of the catalog copy", () => {
	test("the first copy is fetched from the public route and stored with its time", async () => {
		const { deps, fetched, stored } = setup({});
		expect(await refreshCatalogWith(`${API}/`, deps)).toBe("updated");
		expect(fetched).toEqual([`${API}/api/catalog/offline-index`]);
		expect(stored()?.savedAt).toBe(NOW);
		expect(stored()?.index.entries.map((entry) => entry.name)).toEqual([
			"Alpha",
		]);
	});

	test("at most once a day", async () => {
		const fresh = setup({ copy: oldCopy(CATALOG_REFRESH_MS - 1000) });
		expect(await refreshCatalogWith(API, fresh.deps)).toBe("fresh");
		expect(fresh.fetched).toEqual([]);
		const stale = setup({ copy: oldCopy(CATALOG_REFRESH_MS + 1000) });
		expect(await refreshCatalogWith(API, stale.deps)).toBe("updated");
		expect(stale.fetched).toHaveLength(1);
	});

	test("not without a connection and not on data saver", async () => {
		for (const options of [{ online: false }, { saveData: true }]) {
			const { deps, fetched } = setup(options);
			expect(await refreshCatalogWith(API, deps)).toBe("skipped");
			expect(fetched).toEqual([]);
		}
	});

	test("not without a valid API address", async () => {
		for (const apiUrl of [undefined, null, "", "not a url", "ftp://x.test"]) {
			const { deps, fetched } = setup({});
			expect(await refreshCatalogWith(apiUrl, deps)).toBe("skipped");
			expect(fetched).toEqual([]);
		}
	});

	test("a bad answer keeps the copy that is there", async () => {
		const bodies = [
			null,
			"not json",
			JSON.stringify({ entries: [], news: [], version: 99 }),
			// An index without entries is not worth replacing a copy with.
			answer([]),
			"x".repeat(CATALOG_MAX_CHARS + 1),
		];
		for (const body of bodies) {
			const before = oldCopy(CATALOG_REFRESH_MS * 2);
			const { deps, stored } = setup({ body, copy: before });
			expect(await refreshCatalogWith(API, deps)).toBe("failed");
			expect(stored()).toBe(before);
		}
	});

	test("a failing store or fetch never rejects", async () => {
		const { deps } = setup({});
		const broken: RefreshDeps = {
			...deps,
			fetchText: () => Promise.reject(new TypeError("offline")),
			store: {
				read: () => Promise.reject(new Error("no storage")),
				write: () => Promise.reject(new Error("no storage")),
			},
		};
		expect(await refreshCatalogWith(API, broken)).toBe("failed");
	});
});

describe("the catalog copy is public data", () => {
	test("the purge of the worker deletes the outbox and leaves the catalog copy", async () => {
		const loaded = loadServiceWorker();
		expect(loaded.api.USER_DATABASES).not.toContain(CATALOG_DATABASE);
		await loaded.dispatchMessage({ type: "un:purge-user" });
		await loaded.dispatchMessage({ type: "un:session", userId: "user-a" });
		await loaded.dispatchMessage({ type: "un:session", userId: null });
		expect(loaded.deletedDatabases).toContain(OUTBOX_DATABASE);
		expect(loaded.deletedDatabases).not.toContain(CATALOG_DATABASE);
	});

	test("the worker does not keep the index in a user cache", () => {
		const loaded = loadServiceWorker({ api: API });
		expect(loaded.api.isDataPath("/api/catalog/offline-index")).toBe(false);
		expect(
			loaded.api.classifyRequest(
				{ method: "GET", url: `${API}/api/catalog/offline-index` },
				loaded.api.config
			)
		).toBe("bypass");
	});
});
