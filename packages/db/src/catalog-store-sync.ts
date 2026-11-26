import { readFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import {
	type CatalogStoreEntry,
	type CatalogStoreManifest,
	getCatalogStoreSourceRef,
	type InstallFileBundle,
	isCatalogStoreSourceRef,
	parseCatalogStoreManifest,
} from "@updatenight/types/catalog-store";
import type { CatalogEntryKind } from "@updatenight/types/entry";
import type { Types } from "mongoose";
import { Entry } from "./models/entry.model.ts";
import { EntryFileBundle } from "./models/entry-file-bundle.model.ts";

const MANAGED_SOURCE_REF_QUERY = /^catalog-store:/;
const WRITE_BATCH_SIZE = 100;
const COMPONENT_FIELDS = [
	"componentLibrarySlug",
	"componentPreview",
	"componentSlug",
	"parentLibraryId",
] as const;
const OPTIONAL_ENTRY_FIELDS = [
	"body",
	"componentLibrarySlug",
	"componentPreview",
	"componentSlug",
	"discountCode",
	"discountValue",
	"docsUrl",
	"installSnippet",
	"ogImage",
	"pricingNotes",
	"repoUrl",
] as const;

interface CatalogStoreEntryRow extends Record<string, unknown> {
	_id: Types.ObjectId;
	componentLibrarySlug?: string;
	componentSlug?: string;
	kind: CatalogEntryKind;
	slug: string;
	source?: { kind: string; ref?: string };
	status?: string;
}

export interface CatalogStoreSyncResult {
	entries: {
		archived: number;
		inserted: number;
		unchanged: number;
		updated: number;
	};
	installFiles: {
		removed: number;
		unchanged: number;
		upserted: number;
	};
}

function entryKey(kind: string, slug: string): string {
	return `${kind}\u0000${slug}`;
}

function componentIdentityKey(
	librarySlug: string,
	componentSlug: string
): string {
	return entryKey("component", `${librarySlug}/${componentSlug}`);
}

function valuesEqual(left: unknown, right: unknown): boolean {
	if (Object.is(left, right)) {
		return true;
	}
	if (Array.isArray(left) || Array.isArray(right)) {
		return (
			Array.isArray(left) &&
			Array.isArray(right) &&
			left.length === right.length &&
			left.every((value, index) => valuesEqual(value, right[index]))
		);
	}
	if (
		typeof left !== "object" ||
		left === null ||
		typeof right !== "object" ||
		right === null
	) {
		return false;
	}

	const leftToHexString = Reflect.get(left, "toHexString");
	const rightToHexString = Reflect.get(right, "toHexString");
	if (
		typeof leftToHexString === "function" ||
		typeof rightToHexString === "function"
	) {
		return (
			typeof leftToHexString === "function" &&
			typeof rightToHexString === "function" &&
			leftToHexString.call(left) === rightToHexString.call(right)
		);
	}

	const leftKeys = Object.keys(left);
	const rightKeys = Object.keys(right);
	return (
		leftKeys.length === rightKeys.length &&
		leftKeys.every(
			(key) =>
				Object.hasOwn(right, key) &&
				valuesEqual(Reflect.get(left, key), Reflect.get(right, key))
		)
	);
}

function getEntryUpdate(
	entry: CatalogStoreEntry,
	parentLibraryId?: Types.ObjectId
) {
	const sourceRef = getCatalogStoreSourceRef(entry.kind, entry.slug);
	const setFields = {
		categories: entry.categories,
		description: entry.description,
		featured: entry.featured ?? false,
		homepageUrl: entry.homepageUrl,
		kind: entry.kind,
		name: entry.name,
		pricing: entry.pricing,
		screenshots: entry.screenshots,
		slug: entry.slug,
		source: { kind: "github", ref: sourceRef },
		status: "published",
		tagline: entry.tagline,
		tags: entry.tags,
		...(entry.body === undefined ? {} : { body: entry.body }),
		...(entry.componentLibrarySlug === undefined
			? {}
			: { componentLibrarySlug: entry.componentLibrarySlug }),
		...(entry.componentPreview === undefined
			? {}
			: { componentPreview: entry.componentPreview }),
		...(entry.componentSlug === undefined
			? {}
			: { componentSlug: entry.componentSlug }),
		...(entry.discountCode === undefined
			? {}
			: { discountCode: entry.discountCode }),
		...(entry.discountValue === undefined
			? {}
			: { discountValue: entry.discountValue }),
		...(entry.docsUrl === undefined ? {} : { docsUrl: entry.docsUrl }),
		...(entry.installSnippet === undefined
			? {}
			: { installSnippet: entry.installSnippet }),
		...(entry.ogImage === undefined ? {} : { ogImage: entry.ogImage }),
		...(entry.pricingNotes === undefined
			? {}
			: { pricingNotes: entry.pricingNotes }),
		...(entry.repoUrl === undefined ? {} : { repoUrl: entry.repoUrl }),
		...(parentLibraryId === undefined ? {} : { parentLibraryId }),
	};

	const unsetFields: Record<string, 1> = {};
	for (const field of OPTIONAL_ENTRY_FIELDS) {
		if (!(field in entry)) {
			unsetFields[field] = 1;
		}
	}
	if (entry.kind !== "component") {
		for (const field of COMPONENT_FIELDS) {
			unsetFields[field] = 1;
		}
	} else if (parentLibraryId === undefined) {
		unsetFields.parentLibraryId = 1;
	}

	return { setFields, unsetFields };
}

function hasEntryDrift(
	current: object,
	setFields: Record<string, unknown>,
	unsetFields: Record<string, 1>
): boolean {
	for (const [key, value] of Object.entries(setFields)) {
		if (!valuesEqual(Reflect.get(current, key), value)) {
			return true;
		}
	}
	return Object.keys(unsetFields).some(
		(key) => Reflect.get(current, key) !== undefined
	);
}

function fileBundleEqual(
	current: { files?: unknown; integrationPlan?: unknown },
	wanted: InstallFileBundle
): boolean {
	return (
		valuesEqual(current.files ?? [], wanted.files) &&
		valuesEqual(current.integrationPlan, wanted.integrationPlan)
	);
}

async function inBatches<T>(
	items: T[],
	work: (item: T) => Promise<void>
): Promise<void> {
	for (let offset = 0; offset < items.length; offset += WRITE_BATCH_SIZE) {
		const batch = items.slice(offset, offset + WRITE_BATCH_SIZE);
		await Promise.all(batch.map(work));
	}
}

export async function syncCatalogStore(
	catalogDirectory: string
): Promise<CatalogStoreSyncResult> {
	if (!isAbsolute(catalogDirectory)) {
		throw new Error("catalogDirectory must be an absolute path");
	}
	const absoluteCatalogDirectory = resolve(catalogDirectory);
	const manifestText = await readFile(
		join(absoluteCatalogDirectory, "manifest.json"),
		"utf8"
	);
	let manifestInput: unknown;
	try {
		manifestInput = JSON.parse(manifestText);
	} catch (error) {
		throw new Error("catalog-store manifest.json is not valid JSON", {
			cause: error,
		});
	}
	const manifest = parseCatalogStoreManifest(manifestInput);
	return syncParsedCatalogStore(manifest);
}

async function syncParsedCatalogStore(
	manifest: CatalogStoreManifest
): Promise<CatalogStoreSyncResult> {
	const sourceRefs = manifest.entries.map((entry) =>
		getCatalogStoreSourceRef(entry.kind, entry.slug)
	);
	const candidateFilters = manifest.entries.flatMap((entry) => {
		const filters: Record<string, unknown>[] = [
			{ kind: entry.kind, slug: entry.slug },
			{
				"source.kind": "github",
				"source.ref": getCatalogStoreSourceRef(entry.kind, entry.slug),
			},
		];
		if (entry.kind === "component") {
			filters.push({
				componentLibrarySlug: entry.componentLibrarySlug,
				componentSlug: entry.componentSlug,
				kind: "component",
			});
		}
		return filters;
	});

	const [candidateRows, managedRows] = await Promise.all([
		Entry.find({ $or: candidateFilters }).lean<CatalogStoreEntryRow[]>(),
		Entry.find({
			"source.kind": "github",
			"source.ref": { $regex: MANAGED_SOURCE_REF_QUERY },
		}).lean<CatalogStoreEntryRow[]>(),
	]);

	const targetsByKey = new Map(
		manifest.entries.map((entry) => [entryKey(entry.kind, entry.slug), entry])
	);
	const targetsBySourceRef = new Map(
		manifest.entries.map((entry) => [
			getCatalogStoreSourceRef(entry.kind, entry.slug),
			entry,
		])
	);
	const candidatesByKey = new Map(
		candidateRows.map((row) => [entryKey(row.kind, row.slug), row])
	);
	const candidatesByComponentIdentity = new Map<
		string,
		(typeof candidateRows)[number]
	>();
	for (const row of candidateRows) {
		if (
			row.kind === "component" &&
			row.componentLibrarySlug &&
			row.componentSlug
		) {
			candidatesByComponentIdentity.set(
				componentIdentityKey(row.componentLibrarySlug, row.componentSlug),
				row
			);
		}
	}
	assertCandidateOwnership(
		candidateRows,
		manifest,
		targetsByKey,
		targetsBySourceRef
	);

	const libraries = manifest.entries.filter(
		(entry) => entry.kind === "component-library"
	);
	const librarySlugs = libraries.map((entry) => entry.slug);
	const librarySourceRefs = libraries.map((entry) =>
		getCatalogStoreSourceRef(entry.kind, entry.slug)
	);
	const nonComponentEntries = manifest.entries.filter(
		(entry) => entry.kind !== "component"
	);
	const nonComponentStats = await syncEntryBatch(
		nonComponentEntries,
		candidatesByKey,
		candidatesByComponentIdentity
	);

	const libraryRows = await Entry.find({
		kind: "component-library",
		slug: { $in: librarySlugs },
		"source.kind": "github",
		"source.ref": { $in: librarySourceRefs },
		status: "published",
	})
		.select("_id slug source")
		.lean<CatalogStoreEntryRow[]>();
	const libraryIds = new Map<string, Types.ObjectId>(
		libraryRows.map((library): [string, Types.ObjectId] => [
			library.slug,
			library._id,
		])
	);
	const componentEntries = manifest.entries.filter(
		(entry) => entry.kind === "component"
	);
	for (const entry of componentEntries) {
		if (
			!(
				entry.componentLibrarySlug && libraryIds.has(entry.componentLibrarySlug)
			)
		) {
			throw new Error(
				`Cannot sync ${entry.kind}/${entry.slug}: its component library was not published`
			);
		}
	}
	const componentStats = await syncEntryBatch(
		componentEntries,
		candidatesByKey,
		candidatesByComponentIdentity,
		libraryIds
	);

	const { archived, staleRows } = await archiveStaleEntries(
		managedRows,
		sourceRefs
	);

	const installFiles = await syncInstallFiles(manifest, sourceRefs, staleRows);

	return {
		entries: {
			archived,
			inserted: nonComponentStats.inserted + componentStats.inserted,
			unchanged: nonComponentStats.unchanged + componentStats.unchanged,
			updated: nonComponentStats.updated + componentStats.updated,
		},
		installFiles,
	};
}

function assertCandidateOwnership(
	candidateRows: CatalogStoreEntryRow[],
	manifest: CatalogStoreManifest,
	targetsByKey: Map<string, CatalogStoreEntry>,
	targetsBySourceRef: Map<string, CatalogStoreEntry>
): void {
	for (const row of candidateRows) {
		const rowSourceRef = row.source?.ref;
		const sourceTarget =
			typeof rowSourceRef === "string"
				? targetsBySourceRef.get(rowSourceRef)
				: undefined;
		const keyTarget = targetsByKey.get(entryKey(row.kind, row.slug));
		const componentTarget = manifest.entries.find(
			(entry) =>
				entry.kind === "component" &&
				row.kind === "component" &&
				entry.componentLibrarySlug === row.componentLibrarySlug &&
				entry.componentSlug === row.componentSlug
		);
		const target = sourceTarget ?? keyTarget ?? componentTarget;
		if (!target) {
			continue;
		}
		const expectedRef = getCatalogStoreSourceRef(target.kind, target.slug);
		const matchesStoreIdentity =
			row.kind === target.kind &&
			row.slug === target.slug &&
			row.source?.kind === "github" &&
			rowSourceRef === expectedRef;
		const matchesManualSeedIdentity =
			row.source?.kind === "manual" &&
			((row.kind === target.kind && row.slug === target.slug) ||
				(target.kind === "component" &&
					row.kind === "component" &&
					row.componentLibrarySlug === target.componentLibrarySlug &&
					row.componentSlug === target.componentSlug));
		if (!(matchesStoreIdentity || matchesManualSeedIdentity)) {
			throw new Error(
				`Cannot sync ${target.kind}/${target.slug}: a different catalog entry already owns that identity`
			);
		}
	}
}

async function archiveStaleEntries(
	managedRows: CatalogStoreEntryRow[],
	sourceRefs: string[]
): Promise<{ archived: number; staleRows: CatalogStoreEntryRow[] }> {
	const sourceRefSet = new Set(sourceRefs);
	const currentManagedRows = managedRows.filter(
		(row) =>
			typeof row.source?.ref === "string" &&
			isCatalogStoreSourceRef(row.source.ref)
	);
	const staleRows = currentManagedRows.filter(
		(row) => !sourceRefSet.has(row.source?.ref ?? "")
	);
	const publishedStaleRefs = staleRows
		.filter((row) => row.status === "published")
		.map((row) => row.source?.ref)
		.filter((ref): ref is string => typeof ref === "string");
	if (publishedStaleRefs.length === 0) {
		return { archived: 0, staleRows };
	}
	const archiveResult = await Entry.updateMany(
		{
			_id: { $in: staleRows.map((row) => row._id) },
			"source.kind": "github",
			"source.ref": { $in: publishedStaleRefs },
			status: "published",
		},
		{ $set: { status: "archived" } }
	);
	return { archived: archiveResult.modifiedCount, staleRows };
}

async function syncInstallFiles(
	manifest: CatalogStoreManifest,
	sourceRefs: string[],
	staleRows: CatalogStoreEntryRow[]
): Promise<CatalogStoreSyncResult["installFiles"]> {
	const syncedRows = await Entry.find({
		"source.kind": "github",
		"source.ref": { $in: sourceRefs },
		status: "published",
	})
		.select("_id kind slug source")
		.lean<CatalogStoreEntryRow[]>();
	const entryIdsBySourceRef = new Map(
		syncedRows.map((row) => [row.source?.ref ?? "", row._id])
	);
	const bundlesToWrite = manifest.entries.flatMap((entry) => {
		if (!entry.installFiles) {
			return [];
		}
		const sourceRef = getCatalogStoreSourceRef(entry.kind, entry.slug);
		const entryId = entryIdsBySourceRef.get(sourceRef);
		if (!entryId) {
			throw new Error(
				`Cannot store install files for ${entry.kind}/${entry.slug}: the entry was not synced`
			);
		}
		return [{ entryId, bundle: entry.installFiles }];
	});
	const bundleEntryIds = bundlesToWrite.map((bundle) => bundle.entryId);
	const existingBundles =
		bundleEntryIds.length > 0
			? await EntryFileBundle.find({ entryId: { $in: bundleEntryIds } }).lean()
			: [];
	const existingBundlesByEntryId = new Map(
		existingBundles.map((bundle) => [bundle.entryId.toString(), bundle])
	);
	let installFilesUpserted = 0;
	let installFilesUnchanged = 0;
	const changedBundles = bundlesToWrite.filter(({ bundle, entryId }) => {
		const current = existingBundlesByEntryId.get(entryId.toString());
		if (current && fileBundleEqual(current, bundle)) {
			installFilesUnchanged += 1;
			return false;
		}
		return true;
	});
	await inBatches(changedBundles, async ({ bundle, entryId }) => {
		const setFields =
			bundle.integrationPlan === undefined
				? { files: bundle.files }
				: { files: bundle.files, integrationPlan: bundle.integrationPlan };
		const update = {
			$set: setFields,
			$setOnInsert: { entryId },
			...(bundle.integrationPlan === undefined
				? { $unset: { integrationPlan: 1 } }
				: {}),
		};
		const result = await EntryFileBundle.updateOne({ entryId }, update, {
			upsert: true,
		});
		if (result.upsertedCount > 0 || result.modifiedCount > 0) {
			installFilesUpserted += 1;
		}
	});

	const sourceRefsWithFiles = new Set(
		manifest.entries
			.filter((entry) => entry.installFiles !== undefined)
			.map((entry) => getCatalogStoreSourceRef(entry.kind, entry.slug))
	);
	const entryIdsWithoutFiles = syncedRows
		.filter((row) => !sourceRefsWithFiles.has(row.source?.ref ?? ""))
		.map((row) => row._id);
	const bundleIdsToRemove = [
		...staleRows.map((row) => row._id),
		...entryIdsWithoutFiles,
	];
	let installFilesRemoved = 0;
	if (bundleIdsToRemove.length > 0) {
		const deleteResult = await EntryFileBundle.deleteMany({
			entryId: { $in: bundleIdsToRemove },
		});
		installFilesRemoved = deleteResult.deletedCount;
	}

	return {
		removed: installFilesRemoved,
		unchanged: installFilesUnchanged,
		upserted: installFilesUpserted,
	};
}

async function syncEntryBatch(
	entries: CatalogStoreEntry[],
	candidatesByKey: Map<string, CatalogStoreEntryRow>,
	candidatesByComponentIdentity: Map<string, CatalogStoreEntryRow>,
	libraryIds?: Map<string, Types.ObjectId>
): Promise<{ inserted: number; unchanged: number; updated: number }> {
	let inserted = 0;
	let unchanged = 0;
	let updated = 0;
	await inBatches(entries, async (entry) => {
		const parentLibraryId =
			entry.kind === "component"
				? libraryIds?.get(entry.componentLibrarySlug ?? "")
				: undefined;
		const { setFields, unsetFields } = getEntryUpdate(entry, parentLibraryId);
		const current =
			candidatesByKey.get(entryKey(entry.kind, entry.slug)) ??
			(entry.kind === "component" &&
			entry.componentLibrarySlug &&
			entry.componentSlug
				? candidatesByComponentIdentity.get(
						componentIdentityKey(
							entry.componentLibrarySlug,
							entry.componentSlug
						)
					)
				: undefined);
		if (current && !hasEntryDrift(current, setFields, unsetFields)) {
			unchanged += 1;
			return;
		}

		const update = {
			$set: setFields,
			$setOnInsert: { publishedAt: new Date() },
			...(Object.keys(unsetFields).length > 0 ? { $unset: unsetFields } : {}),
		};
		const filter =
			current?.source?.kind === "manual"
				? { _id: current._id, "source.kind": "manual" }
				: {
						kind: entry.kind,
						slug: entry.slug,
						"source.kind": "github",
						"source.ref": getCatalogStoreSourceRef(entry.kind, entry.slug),
					};
		const result = await Entry.updateOne(filter, update, { upsert: true });
		if (result.upsertedCount > 0) {
			inserted += 1;
		} else if (result.modifiedCount > 0) {
			updated += 1;
		} else {
			unchanged += 1;
		}
	});
	return { inserted, unchanged, updated };
}
