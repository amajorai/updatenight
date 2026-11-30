import {
	type CatalogStoreEntry,
	getCatalogStoreSourceRef,
	type InstallFileBundle,
} from "@updatenight/types/catalog-store";
import type { CatalogEntryKind } from "@updatenight/types/entry";
import type { Types } from "mongoose";

// Helpers of catalog-store-sync.ts: identity keys, deep equality, the
// entry update a manifest entry asks for, and batched writes.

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

export interface CatalogStoreEntryRow extends Record<string, unknown> {
	_id: Types.ObjectId;
	componentLibrarySlug?: string;
	componentSlug?: string;
	kind: CatalogEntryKind;
	slug: string;
	source?: { kind: string; ref?: string };
	status?: string;
}

export function entryKey(kind: string, slug: string): string {
	return `${kind}\u0000${slug}`;
}

export function componentIdentityKey(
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

export function getEntryUpdate(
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

export function hasEntryDrift(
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

export function fileBundleEqual(
	current: { files?: unknown; integrationPlan?: unknown },
	wanted: InstallFileBundle
): boolean {
	return (
		valuesEqual(current.files ?? [], wanted.files) &&
		valuesEqual(current.integrationPlan, wanted.integrationPlan)
	);
}

export async function inBatches<T>(
	items: T[],
	work: (item: T) => Promise<void>
): Promise<void> {
	for (let offset = 0; offset < items.length; offset += WRITE_BATCH_SIZE) {
		const batch = items.slice(offset, offset + WRITE_BATCH_SIZE);
		await Promise.all(batch.map(work));
	}
}
