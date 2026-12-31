/**
 * Writes discovered components into the catalog: upsert by (library,
 * component slug), never a duplicate, draft on disappear, never a delete.
 */
import { buildComponentEntrySlug } from "@updatenight/types/component-library";
import { normalizeTags } from "@updatenight/types/tags";
import { isCapturedPreview } from "./captured-preview.ts";
import type { DiscoverySource, EnrichedComponent } from "./discover.ts";
import {
	cleanTagline,
	decideComponentStatus,
	usefulDescription,
} from "./rules.ts";
import {
	type EntryModel,
	inheritedLogo,
	isDuplicateKey,
	type LibraryRow,
	type Row,
} from "./sync-rows.ts";

export {
	COMPONENT_CAPTURE_PATH,
	isCapturedPreview,
} from "./captured-preview.ts";
export {
	type LegacyComponentRow,
	type LegacyLinkResult,
	type LegacyMatch,
	linkLegacyComponents,
	matchLegacyComponent,
} from "./sync-legacy.ts";
export {
	type EntryModel,
	inheritedLogo,
	LIBRARY_FIELDS,
	type LibraryRow,
} from "./sync-rows.ts";

const DISCOVERY_SOURCES: readonly string[] = [
	"registry",
	"sitemap",
	"html",
	"tree",
];
const MAX_NOTE_LENGTH = 1000;

export interface SyncInput {
	components: EnrichedComponent[];
	notes: string[];
	source: DiscoverySource | "ai" | "none";
	/** Sources that were not read, or not in full: nothing is gone from them. */
	unread?: readonly DiscoverySource[];
}

export interface SyncStats {
	created: number;
	drafts: number;
	errors: number;
	merged: number;
	missing: number;
	published: number;
	updated: number;
}

export function emptySyncStats(): SyncStats {
	return {
		created: 0,
		drafts: 0,
		errors: 0,
		merged: 0,
		missing: 0,
		published: 0,
		updated: 0,
	};
}

/** Scraped by a component sync or the admin import, not written by hand or AI. */
function isSyncOwned(row: Row): boolean {
	return row.source?.kind === "component-library";
}

/** Whether this sync may set `row` to draft when it is missing. */
function belongsToSource(row: Row, input: SyncInput): boolean {
	if (!isSyncOwned(row)) {
		return false;
	}
	if (input.source === "ai") {
		return row.componentSource === "ai";
	}
	const unread: readonly string[] = input.unread ?? [];
	// Without a source of its own, the row may come from the one not read.
	if (
		unread.includes(input.source) ||
		(unread.length > 0 && !row.componentSource) ||
		unread.includes(row.componentSource)
	) {
		return false;
	}
	return (
		!row.componentSource || DISCOVERY_SOURCES.includes(row.componentSource)
	);
}

function scrapedValues(
	library: LibraryRow,
	component: EnrichedComponent,
	source: SyncInput["source"],
	now: Date
) {
	const description = usefulDescription(component.description, component.name, [
		library.name,
		library.slug,
	]);
	return {
		name: component.name,
		tagline: cleanTagline(description),
		description,
		homepageUrl: component.docsUrl ?? library.homepageUrl,
		...(component.docsUrl ? { docsUrl: component.docsUrl } : {}),
		...(library.repoUrl ? { repoUrl: library.repoUrl } : {}),
		...(component.installSnippet
			? { installSnippet: component.installSnippet }
			: {}),
		categories: ["components"],
		tags: normalizeTags([
			library.name,
			component.block ? "block" : "component",
		]),
		parentLibraryId: library._id,
		componentLibrarySlug: library.slug,
		componentSlug: component.slug,
		...(component.preview ? { componentPreview: component.preview } : {}),
		...(component.image
			? { ogImage: component.image, screenshots: [component.image] }
			: {}),
		componentSource: source,
		componentSyncedAt: now,
	};
}

/**
 * The scraped values for a component whose page was not read this time, with
 * the name, texts and link an earlier sync found. A page that was read, or
 * that is gone, does count.
 */
function keepUnread(
	row: Row,
	library: LibraryRow,
	component: EnrichedComponent,
	values: ReturnType<typeof scrapedValues>
): ReturnType<typeof scrapedValues> {
	const description =
		values.description ||
		usefulDescription(row.description, row.name, [library.name, library.slug]);
	return {
		...values,
		...(component.pageUnread && row.name ? { name: row.name } : {}),
		description,
		tagline: values.tagline || (description && row.tagline) || "",
		homepageUrl:
			component.docsUrl ?? row.docsUrl ?? row.homepageUrl ?? values.homepageUrl,
	};
}

/** Fields a merged entry written by hand or by AI gets only when it lacks them. */
function fillMissing(
	row: Row,
	values: ReturnType<typeof scrapedValues>
): Record<string, unknown> {
	const patch: Record<string, unknown> = {};
	for (const key of [
		"installSnippet",
		"docsUrl",
		"componentPreview",
		"ogImage",
		"description",
		"tagline",
	] as const) {
		const value = values[key as keyof typeof values];
		const current = row[key];
		if (value && !(typeof current === "string" ? current.trim() : current)) {
			patch[key] = value;
		}
	}
	if (values.ogImage && !(row.screenshots?.length > 0)) {
		patch.screenshots = [values.ogImage];
	}
	patch.componentSyncedAt = values.componentSyncedAt;
	return patch;
}

/** Scraped text whose change counts as an update of the component. */
const CONTENT_FIELDS = [
	"name",
	"tagline",
	"description",
	"docsUrl",
	"installSnippet",
] as const;

/**
 * True when a sync brings different text for a component it owns. A field
 * the sync found nothing for this time is no change: a page that failed to
 * load reads as empty, and that is not an update of the component.
 * Pictures are left out: their addresses move without the component changing.
 */
function contentChanged(
	row: Row,
	values: ReturnType<typeof scrapedValues>
): boolean {
	const scraped: Record<string, unknown> = values;
	return CONTENT_FIELDS.some((key) => {
		const found = scraped[key];
		return typeof found === "string" && found !== "" && found !== row[key];
	});
}

function statusPatch(
	row: Row | undefined,
	status: "published" | "draft",
	now: Date
): Record<string, unknown> {
	if (row?.status === "archived") {
		return {};
	}
	if (status === "published") {
		return row?.publishedAt ? { status } : { status, publishedAt: now };
	}
	return { status };
}

/**
 * What a sync writes over a component it owns: the scraped values (a photo
 * of the live demo beats the library's share card, so that one is kept),
 * the status, and the day of the change when the text is new or this is
 * its first day in the catalog.
 */
function ownedPatch(
	row: Row,
	values: ReturnType<typeof scrapedValues>,
	status: "published" | "draft",
	now: Date
): Record<string, unknown> {
	const { componentPreview: _scrapedPreview, ...rest } = values;
	const published = statusPatch(row, status, now);
	const changed = contentChanged(row, values) || "publishedAt" in published;
	return {
		...(isCapturedPreview(row.componentPreview) ? rest : values),
		...published,
		...(changed ? { componentChangedAt: now } : {}),
	};
}

interface UpsertContext {
	/** The registry, the only source that knows a block, did not answer. */
	kindUnread: boolean;
	libraryPublished: boolean;
	now: Date;
	ref?: string;
	row: Row | undefined;
	source: SyncInput["source"];
	stats: SyncStats;
}

/** What this sync knows of a component, with what it could not read again. */
function currentValues(
	library: LibraryRow,
	component: EnrichedComponent,
	{ kindUnread, now, row, source }: UpsertContext
) {
	const scraped = scrapedValues(library, component, source, now);
	if (kindUnread && row && isSyncOwned(row) && row.tags?.length > 0) {
		scraped.tags = row.tags;
	}
	const unread = component.pageUnread ?? !component.docsUrl;
	return row && isSyncOwned(row) && unread
		? {
				hasPreview: Boolean(component.preview ?? row.componentPreview),
				values: keepUnread(row, library, component, scraped),
			}
		: { hasPreview: Boolean(component.preview), values: scraped };
}

/** Creates, updates or merges one component and counts it. */
async function upsertComponent(
	Entry: EntryModel,
	library: LibraryRow,
	component: EnrichedComponent,
	context: UpsertContext
): Promise<void> {
	const { now, row, stats } = context;
	const { hasPreview, values } = currentValues(library, component, context);
	const status = decideComponentStatus({
		description: values.description,
		hasPreview,
		libraryPublished: context.libraryPublished,
		name: values.name,
	});
	if (!row) {
		await Entry.create({
			...values,
			...inheritedLogo(row, library),
			kind: "component",
			slug: buildComponentEntrySlug(String(library._id), component.slug),
			pricing: library.pricing ?? "unknown",
			status,
			...(status === "published" ? { publishedAt: now } : {}),
			componentChangedAt: now,
			source: {
				kind: "component-library",
				...(context.ref ? { ref: context.ref } : {}),
			},
		});
		stats.created++;
	} else if (isSyncOwned(row)) {
		await Entry.updateOne(
			{ _id: row._id },
			{
				$set: {
					...ownedPatch(row, values, status, now),
					...inheritedLogo(row, library),
				},
				$unset: { componentSyncNote: "" },
			}
		);
		stats.updated++;
	} else {
		const promote = row.status === "draft" && status === "published";
		await Entry.updateOne(
			{ _id: row._id },
			{
				$set: {
					...fillMissing(row, values),
					...inheritedLogo(row, library),
					...(promote ? statusPatch(row, status, now) : {}),
				},
			}
		);
		stats.merged++;
	}
	if (row?.status === "archived") {
		return;
	}
	const finalStatus =
		row && !isSyncOwned(row) && row.status !== "draft" ? row.status : status;
	if (finalStatus === "published") {
		stats.published++;
	} else {
		stats.drafts++;
	}
}

/** Owned components the sync did not find again go to draft with a note. */
async function draftMissingComponents(
	Entry: EntryModel,
	existing: readonly Row[],
	input: SyncInput,
	now: Date
): Promise<number> {
	const found = new Set(input.components.map((component) => component.slug));
	const missing = existing.filter(
		(row) =>
			!found.has(row.componentSlug) &&
			belongsToSource(row, input) &&
			row.status !== "archived" &&
			!row.componentSyncNote
	);
	const day = now.toISOString().slice(0, 10);
	for (const row of missing) {
		await Entry.updateOne(
			{ _id: row._id },
			{
				$set: {
					status: "draft",
					componentSyncNote: `Not found in the library's ${input.source} source on ${day}`,
				},
			}
		);
	}
	return missing.length;
}

/**
 * Upserts the components of one library. New components are created as
 * sync-owned entries. Entries the sync owns are updated in full; a merged
 * entry that was written by hand or by AI only gets missing fields and is
 * never moved back to draft. Archived entries stay archived. When the sync
 * found components, owned components it did not find again go to draft
 * with a note. Nothing is deleted.
 */
export async function syncLibraryComponents(
	Entry: EntryModel,
	library: LibraryRow,
	input: SyncInput,
	options: { now: Date; ref?: string }
): Promise<SyncStats> {
	const { now } = options;
	const stats = emptySyncStats();
	const libraryPublished = library.status === "published";
	const kindUnread =
		input.source !== "registry" && Boolean(input.unread?.includes("registry"));
	const existing: Row[] = await Entry.find({
		kind: "component",
		parentLibraryId: library._id,
	}).lean();
	const bySlug = new Map<string, Row>(
		existing.map((row) => [row.componentSlug, row])
	);

	for (const component of input.components) {
		try {
			await upsertComponent(Entry, library, component, {
				kindUnread,
				libraryPublished,
				now,
				ref: options.ref,
				row: bySlug.get(component.slug),
				source: input.source,
				stats,
			});
		} catch (error) {
			if (!isDuplicateKey(error)) {
				throw error;
			}
			stats.errors++;
		}
	}

	if (input.components.length > 0) {
		stats.missing = await draftMissingComponents(Entry, existing, input, now);
	}

	await Entry.updateOne(
		{ _id: library._id },
		{ $set: libraryPatch(library, input, now) }
	);
	return stats;
}

function libraryPatch(
	library: LibraryRow,
	input: SyncInput,
	now: Date
): Record<string, unknown> {
	// A library whose components came from the AI fallback keeps that
	// source when a later sync without AI finds nothing.
	const keepAi = input.source === "none" && library.componentSource === "ai";
	const note =
		input.source === "none" || input.components.length === 0
			? input.notes.join("; ").slice(0, MAX_NOTE_LENGTH)
			: "";
	return {
		componentSource: keepAi ? "ai" : input.source,
		componentSyncedAt: now,
		componentSyncNote: note,
	};
}
