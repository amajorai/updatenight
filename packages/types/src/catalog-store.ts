import {
	expectRecord,
	isCatalogEntryKind,
	isPricingTier,
	optionalString,
	parseBody,
	parseComponentPreview,
	parseHttpsUrl,
	parseInstallFiles,
	parseSlug,
	parseStringArray,
	requiredString,
} from "./catalog-store-fields.ts";
import {
	CATALOG_STORE_LIMITS,
	CATALOG_STORE_SCHEMA_VERSION,
	CATALOG_STORE_SOURCE_PREFIX,
	type CatalogStoreEntry,
	type CatalogStoreManifest,
	type InstallFileBundle,
} from "./catalog-store-schema.ts";
import { isComponentSlug } from "./component-library.ts";
import type { CatalogEntryKind } from "./entry.ts";

export type {
	CatalogStoreEntry,
	CatalogStoreManifest,
	InstallFile,
	InstallFileBundle,
} from "./catalog-store-schema.ts";
export {
	CATALOG_STORE_LIMITS,
	CATALOG_STORE_SCHEMA_VERSION,
	CATALOG_STORE_SOURCE_PREFIX,
} from "./catalog-store-schema.ts";

const CATALOG_STORE_REF_PATTERN =
	/^catalog-store:(?:tool|skill|mcp|component-library|component)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function parseCatalogStoreInstallFiles(
	value: unknown
): InstallFileBundle {
	return parseInstallFiles(value, "installFiles");
}

function parseEntry(value: unknown, index: number): CatalogStoreEntry {
	const path = `entries[${index}]`;
	const record = expectRecord(value, path, [
		"body",
		"categories",
		"componentLibrarySlug",
		"componentPreview",
		"componentSlug",
		"description",
		"discountCode",
		"discountValue",
		"docsUrl",
		"featured",
		"homepageUrl",
		"installFiles",
		"installSnippet",
		"kind",
		"name",
		"ogImage",
		"pricing",
		"pricingNotes",
		"repoUrl",
		"screenshots",
		"slug",
		"tagline",
		"tags",
	]);

	const kind = requiredString(record, "kind", path, 32);
	if (!isCatalogEntryKind(kind)) {
		throw new Error(`${path}.kind is not a supported catalog kind`);
	}
	const slug = parseSlug(
		requiredString(record, "slug", path, 160),
		`${path}.slug`
	);
	const pricing = requiredString(record, "pricing", path, 32);
	if (!isPricingTier(pricing)) {
		throw new Error(`${path}.pricing is not a supported pricing tier`);
	}

	const entry: CatalogStoreEntry = {
		categories: parseStringArray(
			record.categories,
			`${path}.categories`,
			50,
			128
		),
		description: requiredString(record, "description", path, 32_768),
		homepageUrl: parseHttpsUrl(
			requiredString(record, "homepageUrl", path, 2048),
			`${path}.homepageUrl`
		),
		kind,
		name: requiredString(record, "name", path, 256),
		pricing,
		screenshots: parseStringArray(
			record.screenshots,
			`${path}.screenshots`,
			30,
			2048
		),
		slug,
		tagline: requiredString(record, "tagline", path, 1024),
		tags: parseStringArray(record.tags, `${path}.tags`, 100, 128),
	};

	const repoUrl = optionalString(record, "repoUrl", path, 2048);
	if (repoUrl !== undefined) {
		entry.repoUrl = parseHttpsUrl(repoUrl, `${path}.repoUrl`);
	}
	const docsUrl = optionalString(record, "docsUrl", path, 2048);
	if (docsUrl !== undefined) {
		entry.docsUrl = parseHttpsUrl(docsUrl, `${path}.docsUrl`);
	}
	const installSnippet = optionalString(record, "installSnippet", path, 32_768);
	if (installSnippet !== undefined) {
		entry.installSnippet = installSnippet;
	}
	const ogImage = optionalString(record, "ogImage", path, 2048);
	if (ogImage !== undefined) {
		entry.ogImage = parseHttpsUrl(ogImage, `${path}.ogImage`);
	}
	const pricingNotes = optionalString(record, "pricingNotes", path, 4096);
	if (pricingNotes !== undefined) {
		entry.pricingNotes = pricingNotes;
	}
	const discountCode = optionalString(record, "discountCode", path, 256);
	if (discountCode !== undefined) {
		entry.discountCode = discountCode;
	}
	const discountValue = optionalString(record, "discountValue", path, 1024);
	if (discountValue !== undefined) {
		entry.discountValue = discountValue;
	}
	const componentLibrarySlug = optionalString(
		record,
		"componentLibrarySlug",
		path,
		160
	);
	if (componentLibrarySlug !== undefined) {
		entry.componentLibrarySlug = parseSlug(
			componentLibrarySlug,
			`${path}.componentLibrarySlug`
		);
	}
	const componentSlug = optionalString(record, "componentSlug", path, 160);
	if (componentSlug !== undefined) {
		if (!isComponentSlug(componentSlug)) {
			throw new Error(
				`${path}.componentSlug must be a lowercase URL-safe slug`
			);
		}
		entry.componentSlug = componentSlug;
	}
	if ("componentPreview" in record) {
		entry.componentPreview = parseComponentPreview(
			record.componentPreview,
			`${path}.componentPreview`
		);
	}
	if ("body" in record) {
		entry.body = parseBody(record.body, `${path}.body`);
	}
	if ("featured" in record) {
		if (typeof record.featured !== "boolean") {
			throw new Error(`${path}.featured must be a boolean`);
		}
		entry.featured = record.featured;
	}
	if ("installFiles" in record) {
		entry.installFiles = parseInstallFiles(
			record.installFiles,
			`${path}.installFiles`
		);
	}

	return entry;
}

export function getCatalogStoreSourceRef(
	kind: CatalogEntryKind,
	slug: string
): string {
	return `${CATALOG_STORE_SOURCE_PREFIX}${kind}/${slug}`;
}

export function isCatalogStoreSourceRef(value: string): boolean {
	return CATALOG_STORE_REF_PATTERN.test(value);
}

function validateUniqueEntryIdentities(entries: CatalogStoreEntry[]): void {
	const keys = new Set<string>();
	for (const [index, entry] of entries.entries()) {
		const key = `${entry.kind}\u0000${entry.slug}`;
		if (keys.has(key)) {
			throw new Error(
				`entries[${index}] duplicates ${entry.kind}/${entry.slug}`
			);
		}
		keys.add(key);
	}
}

function validateComponentRelationships(entries: CatalogStoreEntry[]): void {
	const libraries = new Set(
		entries
			.filter((entry) => entry.kind === "component-library")
			.map((entry) => entry.slug)
	);
	const componentIdentities = new Set<string>();
	for (const [index, entry] of entries.entries()) {
		if (entry.kind !== "component") {
			if (
				entry.componentLibrarySlug !== undefined ||
				entry.componentSlug !== undefined ||
				entry.componentPreview !== undefined
			) {
				throw new Error(
					`entries[${index}] component metadata is only valid for component entries`
				);
			}
			continue;
		}

		if (!(entry.componentLibrarySlug && entry.componentSlug)) {
			throw new Error(
				`entries[${index}] components require componentLibrarySlug and componentSlug`
			);
		}
		if (!libraries.has(entry.componentLibrarySlug)) {
			throw new Error(
				`entries[${index}] refers to a component library that is not in the manifest`
			);
		}
		const componentIdentity = `${entry.componentLibrarySlug}\u0000${entry.componentSlug}`;
		if (componentIdentities.has(componentIdentity)) {
			throw new Error(
				`entries[${index}] duplicates component ${entry.componentLibrarySlug}/${entry.componentSlug}`
			);
		}
		componentIdentities.add(componentIdentity);
	}
}

export function parseCatalogStoreManifest(
	value: unknown
): CatalogStoreManifest {
	const manifest = expectRecord(value, "manifest", [
		"entries",
		"schemaVersion",
	]);
	if (manifest.schemaVersion !== CATALOG_STORE_SCHEMA_VERSION) {
		throw new Error(
			`manifest.schemaVersion must be ${CATALOG_STORE_SCHEMA_VERSION}`
		);
	}
	if (
		!Array.isArray(manifest.entries) ||
		manifest.entries.length === 0 ||
		manifest.entries.length > CATALOG_STORE_LIMITS.entries
	) {
		throw new Error(
			`manifest.entries must contain between 1 and ${CATALOG_STORE_LIMITS.entries} entries`
		);
	}

	const entries = manifest.entries.map(parseEntry);
	validateUniqueEntryIdentities(entries);
	validateComponentRelationships(entries);

	return { entries, schemaVersion: CATALOG_STORE_SCHEMA_VERSION };
}
