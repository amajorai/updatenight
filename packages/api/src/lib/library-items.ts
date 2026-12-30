import {
	LIBRARY_ITEM_SOURCES,
	LIBRARY_ITEM_TYPES,
} from "@updatenight/db/library-item-kinds";
import { isObjectId } from "@updatenight/db/object-id";
import { z } from "zod";

/**
 * The private library of pages saved from the browser extension: input
 * checks, the address key that finds a page again and the item as the
 * clients read it. Contract: apps/web/docs/self-library-contract-extension.md.
 */

/** The most pages one person can keep, so one account cannot fill the database. */
export const LIBRARY_ITEM_MAX = 10_000;
export const LIBRARY_PAGE_DEFAULT = 50;
export const LIBRARY_PAGE_MAX = 100;

const URL_MAX = 2048;
const WWW = /^www\./;
const TRAILING_SLASHES = /\/+$/;
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/** An http or https address, or null for anything else. */
export function webUrl(value: unknown): string | null {
	if (typeof value !== "string") {
		return null;
	}
	const trimmed = value.trim();
	if (!trimmed || trimmed.length > URL_MAX) {
		return null;
	}
	try {
		const url = new URL(trimmed);
		return url.protocol === "http:" || url.protocol === "https:"
			? url.href
			: null;
	} catch {
		return null;
	}
}

/**
 * What makes two addresses the same page: no scheme, no www., no hash and
 * no trailing slash. The query stays, since it often names the page.
 */
export function urlKey(value: string): string | null {
	const href = webUrl(value);
	if (!href) {
		return null;
	}
	const url = new URL(href);
	const host = url.host.toLowerCase().replace(WWW, "");
	const path = url.pathname.replace(TRAILING_SLASHES, "");
	return `${host}${path}${url.search}`;
}

/** A regular expression that matches `text` literally. */
export function literalPattern(text: string): string {
	return text.replace(REGEX_SPECIAL, "\\$&");
}

// Optional images and icons: a value that is not a web address (a data:
// icon, a browser-internal favicon) is dropped instead of failing the save.
const optionalWebUrl = z.preprocess(
	(value) => webUrl(value),
	z.string().nullable()
);

const objectIdOrNull = z
	.string()
	.refine(isObjectId, "Invalid id.")
	.transform((value) => value.toLowerCase())
	.nullable()
	.optional()
	.transform((value) => value ?? null);

const optionalText = (max: number) =>
	z
		.string()
		.max(max)
		.nullable()
		.optional()
		.transform((value) => value?.trim() || null);

export const libraryItemInput = z.object({
	url: z
		.string()
		.max(URL_MAX)
		.refine((value) => webUrl(value) !== null, "Only http and https pages.")
		.transform((value) => webUrl(value) as string),
	canonicalUrl: optionalWebUrl.optional().transform((value) => value ?? null),
	title: z.string().trim().min(1).max(500),
	description: z
		.string()
		.max(2000)
		.optional()
		.transform((value) => value?.trim() ?? ""),
	cover: optionalWebUrl.optional().transform((value) => value ?? null),
	favicon: optionalWebUrl.optional().transform((value) => value ?? null),
	siteName: optionalText(200),
	type: z.enum(LIBRARY_ITEM_TYPES),
	tags: z
		.array(z.string().trim().toLowerCase().min(1).max(64))
		.max(30)
		.transform((tags) => [...new Set(tags)]),
	note: z
		.string()
		.max(10_000)
		.transform((value) => value.trim()),
	folderId: objectIdOrNull,
	entryId: objectIdOrNull,
	selection: optionalText(10_000),
	imageUrl: optionalWebUrl.optional().transform((value) => value ?? null),
	source: z.enum(LIBRARY_ITEM_SOURCES),
});

export type LibraryItemInput = z.output<typeof libraryItemInput>;

/** As `folderId` of the list: the pages that are in no folder. */
export const NO_FOLDER = "none";

export const libraryListQuery = z.object({
	q: z.string().trim().max(200).optional(),
	type: z.enum(LIBRARY_ITEM_TYPES).optional(),
	folderId: z
		.string()
		.refine((id) => id === NO_FOLDER || isObjectId(id), "Invalid id.")
		.optional(),
	before: z.string().refine(isObjectId, "Invalid id.").optional(),
	limit: z.coerce
		.number()
		.int()
		.min(1)
		.max(LIBRARY_PAGE_MAX)
		.default(LIBRARY_PAGE_DEFAULT),
});

export interface StoredLibraryItem {
	_id: unknown;
	canonicalUrl?: string | null;
	cover?: string | null;
	createdAt?: Date | string;
	description?: string;
	entryId?: string | null;
	favicon?: string | null;
	folderId?: string | null;
	imageUrl?: string | null;
	note?: string;
	selection?: string | null;
	siteName?: string | null;
	source: string;
	tags?: string[];
	title: string;
	type: string;
	updatedAt?: Date | string;
	url: string;
}

export interface FolderRef {
	_id: string;
	name: string;
}

export interface EntryRef {
	_id: string;
	kind: string;
	logo: string | null;
	name: string;
	slug: string;
}

function iso(value: Date | string | undefined): string {
	return value ? new Date(value).toISOString() : new Date(0).toISOString();
}

/** The item as the extension and the web library read it. */
export function libraryItemAnswer(
	item: StoredLibraryItem,
	folders: Map<string, FolderRef>,
	entries: Map<string, EntryRef>
) {
	const folder = item.folderId ? (folders.get(item.folderId) ?? null) : null;
	const entry = item.entryId ? (entries.get(item.entryId) ?? null) : null;
	return {
		_id: String(item._id),
		url: item.url,
		canonicalUrl: item.canonicalUrl ?? null,
		title: item.title,
		description: item.description ?? "",
		cover: item.cover ?? null,
		favicon: item.favicon ?? null,
		siteName: item.siteName ?? null,
		type: item.type,
		tags: item.tags ?? [],
		note: item.note ?? "",
		// A folder that was deleted since the save reads as no folder.
		folderId: folder?._id ?? null,
		folder,
		// An entry that is gone or not published reads as no entry.
		entryId: entry?._id ?? null,
		entry,
		selection: item.selection ?? null,
		imageUrl: item.imageUrl ?? null,
		private: true as const,
		source: item.source,
		createdAt: iso(item.createdAt),
		updatedAt: iso(item.updatedAt),
	};
}

export type LibraryItemAnswer = ReturnType<typeof libraryItemAnswer>;
