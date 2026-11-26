import { isComponentSlug } from "./component-library.ts";
import {
	CATALOG_ENTRY_KINDS,
	type CatalogEntryKind,
	COMPONENT_DEMO_IDS,
	type ComponentDemoId,
	type ComponentPreview,
	type EntryBody,
	type PricingTier,
} from "./entry.ts";

export const CATALOG_STORE_SCHEMA_VERSION = 1 as const;
export const CATALOG_STORE_SOURCE_PREFIX = "catalog-store:";

export const CATALOG_STORE_LIMITS = {
	entries: 5000,
	fileCount: 128,
	filePathBytes: 512,
	fileBytes: 512 * 1024,
	bundleBytes: 2 * 1024 * 1024,
	integrationPlanBytes: 64 * 1024,
} as const;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WINDOWS_DEVICE_NAME_PATTERN = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const UNSAFE_PATH_CHARACTERS = new Set([
	"<",
	">",
	":",
	'"',
	"|",
	"?",
	"*",
	"\\",
]);
const CATALOG_STORE_REF_PATTERN =
	/^catalog-store:(?:tool|skill|mcp|component-library|component)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isCatalogEntryKind(value: string): value is CatalogEntryKind {
	return CATALOG_ENTRY_KINDS.some((kind) => kind === value);
}

function isComponentDemoId(value: string): value is ComponentDemoId {
	return COMPONENT_DEMO_IDS.some((demoId) => demoId === value);
}

function isPricingTier(value: string): value is PricingTier {
	return (
		value === "free" ||
		value === "freemium" ||
		value === "paid" ||
		value === "open-source" ||
		value === "unknown"
	);
}

export interface InstallFile {
	content: string;
	path: string;
}

export interface InstallFileBundle {
	files: InstallFile[];
	integrationPlan?: string;
}

export interface CatalogStoreEntry {
	body?: EntryBody;
	categories: string[];
	componentLibrarySlug?: string;
	componentPreview?: ComponentPreview;
	componentSlug?: string;
	description: string;
	discountCode?: string;
	discountValue?: string;
	docsUrl?: string;
	featured?: boolean;
	homepageUrl: string;
	installFiles?: InstallFileBundle;
	installSnippet?: string;
	kind: CatalogEntryKind;
	name: string;
	ogImage?: string;
	pricing: PricingTier;
	pricingNotes?: string;
	repoUrl?: string;
	screenshots: string[];
	slug: string;
	tagline: string;
	tags: string[];
}

export interface CatalogStoreManifest {
	entries: CatalogStoreEntry[];
	schemaVersion: typeof CATALOG_STORE_SCHEMA_VERSION;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return false;
	}

	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

function expectRecord(
	value: unknown,
	path: string,
	allowedKeys: readonly string[]
): Record<string, unknown> {
	if (!isRecord(value)) {
		throw new Error(`${path} must be an object`);
	}

	for (const key of Object.keys(value)) {
		if (!allowedKeys.includes(key)) {
			throw new Error(`${path}.${key} is not a supported field`);
		}
	}

	return value;
}

function requiredString(
	record: Record<string, unknown>,
	key: string,
	path: string,
	maxBytes: number
): string {
	const value = record[key];
	if (typeof value !== "string" || value.trim().length === 0) {
		throw new Error(`${path}.${key} must be a non-empty string`);
	}
	if (new TextEncoder().encode(value).byteLength > maxBytes) {
		throw new Error(`${path}.${key} exceeds ${maxBytes} bytes`);
	}
	return value;
}

function optionalString(
	record: Record<string, unknown>,
	key: string,
	path: string,
	maxBytes: number
): string | undefined {
	if (!(key in record)) {
		return;
	}
	return requiredString(record, key, path, maxBytes);
}

function parseSlug(value: string, path: string): string {
	if (value.length > 160 || !SLUG_PATTERN.test(value)) {
		throw new Error(`${path} must be a lowercase URL-safe slug`);
	}
	return value;
}

function parseHttpsUrl(value: string, path: string): string {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw new Error(`${path} must be a valid HTTPS URL`);
	}
	if (url.protocol !== "https:" || url.username || url.password) {
		throw new Error(`${path} must be a valid HTTPS URL`);
	}
	return value;
}

function parseStringArray(
	value: unknown,
	path: string,
	maxItems: number,
	maxItemBytes: number
): string[] {
	if (!Array.isArray(value) || value.length > maxItems) {
		throw new Error(`${path} must be an array with at most ${maxItems} items`);
	}
	return value.map((item, index) => {
		if (
			typeof item !== "string" ||
			item.trim().length === 0 ||
			new TextEncoder().encode(item).byteLength > maxItemBytes
		) {
			throw new Error(`${path}[${index}] must be a non-empty string`);
		}
		return item;
	});
}

function parseBody(value: unknown, path: string): EntryBody {
	const record = expectRecord(value, path, [
		"gettingStarted",
		"keyFeatures",
		"limitations",
		"overview",
		"useCases",
	]);
	return {
		gettingStarted: requiredString(record, "gettingStarted", path, 32_768),
		keyFeatures: parseStringArray(
			record.keyFeatures,
			`${path}.keyFeatures`,
			50,
			512
		),
		limitations: requiredString(record, "limitations", path, 32_768),
		overview: requiredString(record, "overview", path, 32_768),
		useCases: requiredString(record, "useCases", path, 32_768),
	};
}

function parseComponentPreview(value: unknown, path: string): ComponentPreview {
	const record = expectRecord(value, path, ["demoId", "type", "url"]);
	const type = requiredString(record, "type", path, 16);
	if (type === "demo") {
		const demoId = requiredString(record, "demoId", path, 32);
		if (!isComponentDemoId(demoId) || "url" in record) {
			throw new Error(`${path} has an invalid demo preview`);
		}
		return { demoId, type };
	}
	if (type === "image" || type === "video") {
		const url = parseHttpsUrl(
			requiredString(record, "url", path, 2048),
			`${path}.url`
		);
		if ("demoId" in record) {
			throw new Error(`${path} has unexpected demo metadata`);
		}
		return { type, url };
	}
	throw new Error(`${path}.type must be demo, image, or video`);
}

function isSafeInstallFilePath(value: string): boolean {
	if (
		value.length === 0 ||
		new TextEncoder().encode(value).byteLength >
			CATALOG_STORE_LIMITS.filePathBytes ||
		value.startsWith("/") ||
		hasUnsafePathCharacter(value)
	) {
		return false;
	}

	const segments = value.split("/");
	return segments.every((segment) => {
		if (
			segment.length === 0 ||
			segment === "." ||
			segment === ".." ||
			segment.trim() !== segment ||
			segment.endsWith(".") ||
			segment.toLowerCase() === ".git"
		) {
			return false;
		}

		const deviceName = segment.split(".", 1)[0] ?? "";
		return !WINDOWS_DEVICE_NAME_PATTERN.test(deviceName);
	});
}

function hasUnsafePathCharacter(value: string): boolean {
	for (const character of value) {
		const codePoint = character.codePointAt(0);
		if (
			codePoint === undefined ||
			codePoint < 0x20 ||
			codePoint === 0x7f ||
			UNSAFE_PATH_CHARACTERS.has(character)
		) {
			return true;
		}
	}
	return false;
}

function parseInstallFiles(value: unknown, path: string): InstallFileBundle {
	const record = expectRecord(value, path, ["files", "integrationPlan"]);
	if (
		!Array.isArray(record.files) ||
		record.files.length > CATALOG_STORE_LIMITS.fileCount
	) {
		throw new Error(
			`${path}.files must be an array with at most ${CATALOG_STORE_LIMITS.fileCount} items`
		);
	}

	let bundleBytes = 0;
	const seenPaths = new Set<string>();
	const files = record.files.map((file, index): InstallFile => {
		const filePath = `${path}.files[${index}]`;
		const fileRecord = expectRecord(file, filePath, ["content", "path"]);
		const fileName = requiredString(
			fileRecord,
			"path",
			filePath,
			CATALOG_STORE_LIMITS.filePathBytes
		);
		if (!isSafeInstallFilePath(fileName)) {
			throw new Error(`${filePath}.path must be a safe relative path`);
		}
		const duplicateKey = fileName.toLowerCase();
		if (seenPaths.has(duplicateKey)) {
			throw new Error(`${filePath}.path duplicates another file path`);
		}
		seenPaths.add(duplicateKey);

		const content = requiredString(
			fileRecord,
			"content",
			filePath,
			CATALOG_STORE_LIMITS.fileBytes
		);
		bundleBytes += new TextEncoder().encode(content).byteLength;
		if (bundleBytes > CATALOG_STORE_LIMITS.bundleBytes) {
			throw new Error(
				`${path}.files exceeds ${CATALOG_STORE_LIMITS.bundleBytes} bytes in total`
			);
		}
		return { content, path: fileName };
	});

	const integrationPlan = optionalString(
		record,
		"integrationPlan",
		path,
		CATALOG_STORE_LIMITS.integrationPlanBytes
	);
	return integrationPlan === undefined ? { files } : { files, integrationPlan };
}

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
