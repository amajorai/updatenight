/**
 * Writes discovered components into the catalog: upsert by (library,
 * component slug), never a duplicate, draft on disappear, never a delete.
 */
import { buildComponentEntrySlug } from "@updatenight/types/component-library";
import type { ComponentSource } from "@updatenight/types/entry";
import type { DiscoverySource, EnrichedComponent } from "./discover.ts";
import { parseGithubRepoUrl } from "./github-tree.ts";
import { toComponentSlug } from "./names.ts";
import {
	cleanTagline,
	decideComponentStatus,
	usefulDescription,
} from "./rules.ts";
import { siteHost } from "./sitemap.ts";

// biome-ignore lint/suspicious/noExplicitAny: mongoose models are passed in
export type EntryModel = any;
// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
type Row = any;

const DISCOVERY_SOURCES: readonly string[] = [
	"registry",
	"sitemap",
	"html",
	"tree",
];
const MAX_NOTE_LENGTH = 1000;
const TRAILING_SLASHES_RE = /\/+$/;

export interface LibraryRow {
	_id: unknown;
	componentSource?: ComponentSource;
	description?: string;
	docsUrl?: string;
	homepageUrl: string;
	name: string;
	pricing?: string;
	repoUrl?: string;
	slug: string;
	status?: string;
	tagline?: string;
}

export const LIBRARY_FIELDS =
	"_id slug name status homepageUrl docsUrl repoUrl description tagline pricing componentSource";

export interface SyncInput {
	components: EnrichedComponent[];
	notes: string[];
	source: DiscoverySource | "ai" | "none";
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

function isDuplicateKey(error: unknown): boolean {
	return (error as { code?: number } | null)?.code === 11_000;
}

/** Scraped by a component sync or the admin import, not written by hand or AI. */
function isSyncOwned(row: Row): boolean {
	return row.source?.kind === "component-library";
}

/** Whether a sync from `source` may set `row` to draft when it is missing. */
function belongsToSource(row: Row, source: SyncInput["source"]): boolean {
	if (!isSyncOwned(row)) {
		return false;
	}
	if (source === "ai") {
		return row.componentSource === "ai";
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
		tags: [library.name, component.block ? "block" : "component"],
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

interface UpsertContext {
	libraryPublished: boolean;
	now: Date;
	ref?: string;
	row: Row | undefined;
	source: SyncInput["source"];
	stats: SyncStats;
}

/** Creates, updates or merges one component and counts it. */
async function upsertComponent(
	Entry: EntryModel,
	library: LibraryRow,
	component: EnrichedComponent,
	context: UpsertContext
): Promise<void> {
	const { now, row, stats } = context;
	const values = scrapedValues(library, component, context.source, now);
	const status = decideComponentStatus({
		description: values.description,
		hasPreview: Boolean(component.preview),
		libraryPublished: context.libraryPublished,
		name: values.name,
	});
	if (!row) {
		await Entry.create({
			...values,
			kind: "component",
			slug: buildComponentEntrySlug(String(library._id), component.slug),
			pricing: library.pricing ?? "unknown",
			status,
			...(status === "published" ? { publishedAt: now } : {}),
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
				$set: { ...values, ...statusPatch(row, status, now) },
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
			belongsToSource(row, input.source) &&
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

// ---------------------------------------------------------------------------
// Linking component entries that have no library yet
// ---------------------------------------------------------------------------

/** Hosts that many unrelated projects share: never a match by site alone. */
const SHARED_HOSTS = new Set([
	"bitbucket.org",
	"codepen.io",
	"codesandbox.io",
	"dev.to",
	"discord.com",
	"discord.gg",
	"github.com",
	"github.io",
	"gitlab.com",
	"huggingface.co",
	"jsr.io",
	"linkedin.com",
	"medium.com",
	"npmjs.com",
	"producthunt.com",
	"reddit.com",
	"stackblitz.com",
	"t.me",
	"twitter.com",
	"vercel.app",
	"x.com",
	"youtube.com",
]);

function parseUrl(value: string | undefined): URL | undefined {
	if (!value) {
		return;
	}
	try {
		return new URL(value);
	} catch {
		return;
	}
}

function repoKey(value: string | undefined): string | undefined {
	const ref = parseGithubRepoUrl(value);
	return ref ? `${ref.owner}/${ref.repo}`.toLowerCase() : undefined;
}

function siteKey(url: URL | undefined): string | undefined {
	if (!url || url.protocol !== "https:") {
		return;
	}
	const host = siteHost(url.hostname);
	return SHARED_HOSTS.has(host) ? undefined : host;
}

export interface LegacyComponentRow {
	_id: unknown;
	componentSlug?: string;
	docsUrl?: string;
	homepageUrl: string;
	name: string;
	repoUrl?: string;
}

export interface LegacyMatch {
	library: LibraryRow;
	slug: string;
}

function pathPrefixLength(
	libraryUrl: URL | undefined,
	componentUrl: URL
): number {
	if (!libraryUrl) {
		return 0;
	}
	const prefix = libraryUrl.pathname.replace(TRAILING_SLASHES_RE, "");
	const path = componentUrl.pathname;
	return prefix === "" || path === prefix || path.startsWith(`${prefix}/`)
		? prefix.length
		: -1;
}

function slugFromUrl(
	componentUrl: URL,
	library: LibraryRow
): string | undefined {
	const libraryPaths = [library.homepageUrl, library.docsUrl]
		.map((value) => parseUrl(value)?.pathname.replace(TRAILING_SLASHES_RE, ""))
		.filter((path): path is string => path !== undefined);
	const path = componentUrl.pathname.replace(TRAILING_SLASHES_RE, "");
	if (!path || libraryPaths.includes(path)) {
		return;
	}
	const last = path.split("/").at(-1);
	try {
		return last ? toComponentSlug(decodeURIComponent(last)) : undefined;
	} catch {
		return;
	}
}

/**
 * How well a library matches a component: 1 plus the length of the matching
 * homepage path on the same site, 0 for the same GitHub repository, -1 for
 * no match.
 */
function scoreLibrary(
	library: LibraryRow,
	componentUrls: readonly URL[],
	componentRepo: string | undefined
): { score: number; url?: URL } {
	let score = -1;
	let matchedUrl: URL | undefined;
	const librarySites = [library.homepageUrl, library.docsUrl].map(parseUrl);
	for (const url of componentUrls) {
		const key = siteKey(url);
		if (!key) {
			continue;
		}
		for (const libraryUrl of librarySites) {
			if (siteKey(libraryUrl) !== key) {
				continue;
			}
			const length = pathPrefixLength(libraryUrl, url);
			if (length >= 0 && length + 1 > score) {
				score = length + 1;
				matchedUrl = url;
			}
		}
	}
	if (score >= 0) {
		return { score, url: matchedUrl };
	}
	const libraryRepo = repoKey(library.repoUrl) ?? repoKey(library.homepageUrl);
	return componentRepo && libraryRepo && componentRepo === libraryRepo
		? { score: 0 }
		: { score: -1 };
}

/**
 * The library a component entry without a library belongs to: the library
 * on the same site as its homepage or docs URL (shared hosts such as
 * github.com never count), or the library with the same GitHub repository.
 * When several libraries share the site, the one with the longest matching
 * homepage path wins; a tie is no match.
 */
export function matchLegacyComponent(
	component: LegacyComponentRow,
	libraries: readonly LibraryRow[]
): LegacyMatch | undefined {
	const componentUrls = [component.docsUrl, component.homepageUrl]
		.map(parseUrl)
		.filter((url): url is URL => Boolean(url));
	const componentRepo =
		repoKey(component.repoUrl) ?? repoKey(component.homepageUrl);

	let best: { library: LibraryRow; score: number; url?: URL } | undefined;
	let tie = false;
	for (const library of libraries) {
		const { score, url } = scoreLibrary(library, componentUrls, componentRepo);
		if (score < 0) {
			continue;
		}
		if (!best || score > best.score) {
			best = { library, score, url };
			tie = false;
		} else if (score === best.score) {
			tie = true;
		}
	}
	if (!best || tie) {
		return;
	}
	const slug =
		component.componentSlug ??
		(best.url ? slugFromUrl(best.url, best.library) : undefined) ??
		toComponentSlug(component.name);
	return slug ? { library: best.library, slug } : undefined;
}

export interface LegacyLinkResult {
	ambiguousOrNoMatch: Array<{ name: string; url: string }>;
	duplicates: Array<{
		name: string;
		url: string;
		library: string;
		slug: string;
	}>;
	linked: Array<{ name: string; library: string; slug: string }>;
	total: number;
}

/**
 * Links component entries that have no library to the library on their
 * site or repository. A component whose (library, slug) is already taken
 * by another entry is left alone and reported, never duplicated.
 */
export async function linkLegacyComponents(
	Entry: EntryModel
): Promise<LegacyLinkResult> {
	const libraries: LibraryRow[] = await Entry.find({
		kind: "component-library",
	})
		.select(LIBRARY_FIELDS)
		.lean();
	const unlinked: Row[] = await Entry.find({
		kind: "component",
		$or: [{ parentLibraryId: { $exists: false } }, { parentLibraryId: null }],
	})
		.select("_id name homepageUrl docsUrl repoUrl componentSlug")
		.lean();
	const result: LegacyLinkResult = {
		ambiguousOrNoMatch: [],
		duplicates: [],
		linked: [],
		total: unlinked.length,
	};
	for (const component of unlinked) {
		const match = matchLegacyComponent(component, libraries);
		if (!match) {
			result.ambiguousOrNoMatch.push({
				name: component.name,
				url: component.homepageUrl,
			});
			continue;
		}
		const taken = await Entry.findOne({
			kind: "component",
			parentLibraryId: match.library._id,
			componentSlug: match.slug,
			_id: { $ne: component._id },
		})
			.select("_id")
			.lean();
		if (taken) {
			result.duplicates.push({
				name: component.name,
				url: component.homepageUrl,
				library: match.library.slug,
				slug: match.slug,
			});
			continue;
		}
		try {
			await Entry.updateOne(
				{ _id: component._id },
				{
					$set: {
						parentLibraryId: match.library._id,
						componentLibrarySlug: match.library.slug,
						componentSlug: match.slug,
					},
				}
			);
			result.linked.push({
				name: component.name,
				library: match.library.slug,
				slug: match.slug,
			});
		} catch (error) {
			if (!isDuplicateKey(error)) {
				throw error;
			}
			result.duplicates.push({
				name: component.name,
				url: component.homepageUrl,
				library: match.library.slug,
				slug: match.slug,
			});
		}
	}
	return result;
}
