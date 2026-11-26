import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

interface EntryRow extends Record<string, unknown> {
	_id: { toString(): string };
	kind: string;
	slug: string;
	source: { kind: string; ref?: string };
	status: string;
}

interface BundleRow extends Record<string, unknown> {
	entryId: { toString(): string };
	files: Array<{ content: string; path: string }>;
	integrationPlan?: string;
}

interface FakeQuery<T> {
	lean: () => Promise<T[]>;
	select: () => FakeQuery<T>;
}

const entryRows: EntryRow[] = [];
const bundleRows: BundleRow[] = [];
let nextId = 0;
let catalogDirectory = "";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pathValue(value: Record<string, unknown>, path: string): unknown {
	let current: unknown = value;
	for (const segment of path.split(".")) {
		if (!isRecord(current)) {
			return;
		}
		current = current[segment];
	}
	return current;
}

function matchesExpected(actual: unknown, expected: unknown): boolean {
	if (expected instanceof RegExp) {
		return typeof actual === "string" && expected.test(actual);
	}
	if (isRecord(expected)) {
		if (Array.isArray(expected.$in)) {
			return expected.$in.some((candidate) => candidate === actual);
		}
		if (expected.$regex instanceof RegExp) {
			return typeof actual === "string" && expected.$regex.test(actual);
		}
	}
	return actual === expected;
}

function matchesFilter(
	row: EntryRow | BundleRow,
	filter: Record<string, unknown>
): boolean {
	if (Array.isArray(filter.$or)) {
		return filter.$or.some(
			(candidate) => isRecord(candidate) && matchesFilter(row, candidate)
		);
	}
	return Object.entries(filter).every(([key, expected]) => {
		if (key === "$or") {
			return true;
		}
		return matchesExpected(pathValue(row, key), expected);
	});
}

function applyUpdate(
	row: Record<string, unknown>,
	update: Record<string, unknown>,
	isInsert: boolean
): void {
	const setFields = update.$set;
	if (isRecord(setFields)) {
		Object.assign(row, setFields);
	}
	if (isInsert && isRecord(update.$setOnInsert)) {
		Object.assign(row, update.$setOnInsert);
	}
	if (isRecord(update.$unset)) {
		for (const key of Object.keys(update.$unset)) {
			delete row[key];
		}
	}
}

function newId(): { toString(): string } {
	const value = `entry-${++nextId}`;
	return { toString: () => value };
}

function fakeQuery<T>(read: () => T[]): FakeQuery<T> {
	const query: FakeQuery<T> = {
		lean: async () => read(),
		select: () => query,
	};
	return query;
}

function isIdLike(value: unknown): value is { toString(): string } {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof Reflect.get(value, "toString") === "function"
	);
}

const fakeEntryModel = {
	find: (filter: Record<string, unknown>) =>
		fakeQuery(() => entryRows.filter((row) => matchesFilter(row, filter))),
	updateOne: (
		filter: Record<string, unknown>,
		update: Record<string, unknown>,
		options?: { upsert?: boolean }
	) => {
		let row = entryRows.find((candidate) => matchesFilter(candidate, filter));
		if (!row) {
			if (!options?.upsert) {
				return { modifiedCount: 0, upsertedCount: 0 };
			}
			const setFields = isRecord(update.$set) ? update.$set : {};
			row = {
				_id: newId(),
				kind: String(setFields.kind),
				slug: String(setFields.slug),
				source: {
					kind: "github",
					ref: String(pathValue(setFields, "source.ref")),
				},
				status: "published",
			};
			applyUpdate(row, update, true);
			entryRows.push(row);
			return { modifiedCount: 0, upsertedCount: 1 };
		}
		const before = JSON.stringify(row);
		applyUpdate(row, update, false);
		return {
			modifiedCount: before === JSON.stringify(row) ? 0 : 1,
			upsertedCount: 0,
		};
	},
	updateMany: (
		filter: Record<string, unknown>,
		update: Record<string, unknown>
	) => {
		const rows = entryRows.filter((row) => matchesFilter(row, filter));
		for (const row of rows) {
			applyUpdate(row, update, false);
		}
		return { modifiedCount: rows.length };
	},
};

const fakeBundleModel = {
	deleteMany: (filter: Record<string, unknown>) => {
		const matching = bundleRows.filter((row) => matchesFilter(row, filter));
		for (const row of matching) {
			bundleRows.splice(bundleRows.indexOf(row), 1);
		}
		return { deletedCount: matching.length };
	},
	find: (filter: Record<string, unknown>) =>
		fakeQuery(() => bundleRows.filter((row) => matchesFilter(row, filter))),
	updateOne: (
		filter: Record<string, unknown>,
		update: Record<string, unknown>,
		options?: { upsert?: boolean }
	) => {
		let row = bundleRows.find((candidate) => matchesFilter(candidate, filter));
		if (!row) {
			if (!options?.upsert) {
				return { modifiedCount: 0, upsertedCount: 0 };
			}
			const entryId = pathValue(filter, "entryId");
			if (!isIdLike(entryId)) {
				throw new Error("The test bundle needs an entry ID");
			}
			row = { entryId, files: [] };
			applyUpdate(row, update, true);
			bundleRows.push(row);
			return { modifiedCount: 0, upsertedCount: 1 };
		}
		const before = JSON.stringify(row);
		applyUpdate(row, update, false);
		return {
			modifiedCount: before === JSON.stringify(row) ? 0 : 1,
			upsertedCount: 0,
		};
	},
};

mock.module("./models/entry.model.ts", () => ({ Entry: fakeEntryModel }));
mock.module("./models/entry-file-bundle.model.ts", () => ({
	EntryFileBundle: fakeBundleModel,
}));

const { syncCatalogStore } = await import("./catalog-store-sync.ts");

async function writeManifest(
	entries: Record<string, unknown>[]
): Promise<string> {
	catalogDirectory = await mkdtemp(
		join(tmpdir(), "updatenight-catalog-store-")
	);
	await writeFile(
		join(catalogDirectory, "manifest.json"),
		JSON.stringify({ entries, schemaVersion: 1 }),
		"utf8"
	);
	return catalogDirectory;
}

function toolEntry(slug: string): Record<string, unknown> {
	return {
		categories: ["tools"],
		description: `${slug} description`,
		homepageUrl: `https://${slug}.example.com`,
		kind: "tool",
		name: slug,
		pricing: "open-source",
		screenshots: [],
		slug,
		tagline: `${slug} tagline`,
		tags: [],
	};
}

beforeEach(() => {
	entryRows.length = 0;
	bundleRows.length = 0;
	nextId = 0;
});

afterEach(async () => {
	if (catalogDirectory) {
		await rm(catalogDirectory, { force: true, recursive: true });
		catalogDirectory = "";
	}
});

describe("catalog store database sync", () => {
	it("converges on repeated syncs without duplicating entries or bundles", async () => {
		const path = await writeManifest([
			{
				...toolEntry("catalog-tool"),
				installFiles: {
					files: [
						{ content: "export const ready = true;\n", path: "src/index.ts" },
					],
				},
			},
		]);
		const first = await syncCatalogStore(path);
		const second = await syncCatalogStore(path);

		expect(first.entries.inserted).toBe(1);
		expect(first.installFiles.upserted).toBe(1);
		expect(second.entries.unchanged).toBe(1);
		expect(second.installFiles.unchanged).toBe(1);
		expect(entryRows).toHaveLength(1);
		expect(entryRows[0]?.source).toEqual({
			kind: "github",
			ref: "catalog-store:tool/catalog-tool",
		});
		expect(bundleRows).toHaveLength(1);
		expect(bundleRows[0]?.files).toEqual([
			{ content: "export const ready = true;\n", path: "src/index.ts" },
		]);
	});

	it("archives only stale catalog-store rows and keeps unrelated legacy rows", async () => {
		entryRows.push(
			{
				_id: newId(),
				kind: "tool",
				slug: "stale-tool",
				source: { kind: "github", ref: "catalog-store:tool/stale-tool" },
				status: "published",
			},
			{
				_id: newId(),
				kind: "tool",
				slug: "external-github-tool",
				source: { kind: "github", ref: "owner/repository" },
				status: "published",
			},
			{
				_id: newId(),
				kind: "tool",
				slug: "manual-tool",
				source: { kind: "manual" },
				status: "published",
			}
		);
		const path = await writeManifest([toolEntry("current-tool")]);

		const result = await syncCatalogStore(path);

		expect(result.entries.archived).toBe(1);
		expect(entryRows.find((row) => row.slug === "stale-tool")?.status).toBe(
			"archived"
		);
		expect(
			entryRows.find((row) => row.slug === "external-github-tool")?.status
		).toBe("published");
		expect(entryRows.find((row) => row.slug === "manual-tool")?.status).toBe(
			"published"
		);
		expect(entryRows).toHaveLength(4);
	});
});
