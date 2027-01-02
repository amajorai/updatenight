/**
 * Fills the free places of a tool's gallery with the pictures of its app
 * store listing and puts the tool in the "Mobile Apps" category (#121). It
 * runs after the cover rules, on a new or refreshed tool.
 *
 * Only empty places are filled: a cover that is there stays the cover. The
 * one cover it replaces is the GitHub card the cover rules made as their last
 * resort.
 *
 *   bun run bulk store-pictures [--skip N] [--limit N] [--write]
 *
 * does the same for tools that are stored already, all of them or a part;
 * without --write it only says which apps it found.
 */
import {
	fetchPublicHtml,
	fetchPublicText,
} from "../component-libraries-fetch.ts";
import { sleep } from "../sleep.ts";
import {
	isOwnListing,
	readListing,
	type StoreLink,
	type StoreListing,
	type StoreReader,
	storeLink,
	storeLinksOf,
} from "./app-store.ts";
import { type CoverServices, short } from "./covers-resolve.ts";
import { asWebsite, type ImageSize, MAX_SCREENSHOTS } from "./covers-rules.ts";
import { loadPipelineDeps, type PipelineDeps } from "./deps.ts";

export const APP_CATEGORY = "Mobile Apps";
const MAX_CATEGORIES = 3;
/**
 * Tools whose website links to a store app that is not the tool itself: the
 * phone app beside a desktop app, or another app of the same maker. They get
 * no pictures and no category from a store, also not when they are refreshed.
 */
export const NOT_THE_APP: readonly string[] = [
	"google-ai-edge",
	"proxyman",
	"signal-android",
	"tdesktop",
];
/** Smaller than this is an icon or a banner, not a screenshot. */
const MIN_SIDE = 300;
/** Apple allows about 20 lookups a minute. */
const PAUSE_MS = 3500;

interface StoreEntry {
	_id: unknown;
	categories?: string[];
	coverSource?: string;
	homepageUrl?: string;
	kind: string;
	ogImage?: string | null;
	screenshots?: string[];
	slug: string;
}

const FIELDS = {
	categories: 1,
	coverSource: 1,
	homepageUrl: 1,
	kind: 1,
	ogImage: 1,
	screenshots: 1,
	slug: 1,
} as const;

type StoreServices = Pick<CoverServices, "fetchImage" | "now" | "upload">;

export const publicStoreReader: StoreReader = {
	fetchHtml: (url) => fetchPublicHtml(url),
	fetchJson: async (url) =>
		(
			await fetchPublicText(url, [
				"text/javascript",
				"application/json",
				"application/javascript",
			])
		).text,
};

/** The product's own listing, the App Store before Google Play, or null. */
export async function findListing(
	entry: Pick<StoreEntry, "homepageUrl" | "slug">,
	reader: StoreReader
): Promise<StoreListing | null> {
	const direct = storeLink(entry.homepageUrl);
	const website = direct ? undefined : asWebsite(entry.homepageUrl);
	let links: StoreLink[] = [];
	if (direct) {
		links = [{ ...direct, own: true }];
	} else if (website) {
		const page = await reader.fetchHtml(website);
		// An address that leads to GitHub shows GitHub's own app.
		links = asWebsite(page.url) ? storeLinksOf(page) : [];
	}
	let plain: StoreListing | null = null;
	for (const link of links) {
		const listing = await readListing(link, reader).catch(() => null);
		if (listing && isOwnListing(link, listing, { slug: entry.slug, website })) {
			if (listing.pictures.length > 0) {
				return listing;
			}
			plain ??= listing;
		}
	}
	return plain;
}

function isScreenshot(size: ImageSize): boolean {
	return size.width >= MIN_SIDE && size.height >= MIN_SIDE;
}

/** Copies up to `room` pictures of a listing into our own storage. */
async function storeCopies(
	entry: StoreEntry,
	listing: StoreListing,
	room: number,
	services: StoreServices
): Promise<string[]> {
	const version = services.now().getTime().toString(36);
	const stored: string[] = [];
	for (const picture of listing.pictures.slice(0, MAX_SCREENSHOTS)) {
		if (stored.length >= room) {
			break;
		}
		const image = await services.fetchImage(picture).catch(() => null);
		if (!(image && isScreenshot(image.size))) {
			continue;
		}
		const type = image.size.type === "jpeg" ? "jpg" : image.size.type;
		const key = `covers/${entry.kind}/${entry.slug}-store-${stored.length + 1}.${type}`;
		const url = await services.upload(image.bytes, key, image.contentType);
		stored.push(`${url}?v=${version}`);
	}
	return stored;
}

/** The update of one tool, or null when nothing is new. */
export function storeUpdate(
	entry: StoreEntry,
	pictures: readonly string[]
): Record<string, unknown> | null {
	const update: Record<string, unknown> = {};
	const categories = entry.categories ?? [];
	if (
		categories.length < MAX_CATEGORIES &&
		!categories.includes(APP_CATEGORY)
	) {
		update.$addToSet = { categories: APP_CATEGORY };
	}
	if (pictures.length > 0) {
		if (needsCover(entry)) {
			const kept =
				entry.coverSource === "github-card" ? [] : (entry.screenshots ?? []);
			update.$set = {
				ogImage: pictures[0],
				coverSource: "app-store",
				screenshots: [...pictures, ...kept].slice(0, MAX_SCREENSHOTS),
			};
		} else {
			update.$push = {
				screenshots: { $each: pictures, $slice: MAX_SCREENSHOTS },
			};
		}
	}
	return Object.keys(update).length > 0 ? update : null;
}

function needsCover(entry: StoreEntry): boolean {
	return !entry.ogImage || entry.coverSource === "github-card";
}

function freePlaces(entry: StoreEntry): number {
	const gallery = entry.screenshots ?? [];
	// Pictures of an earlier run are in our storage under this name.
	const own = `/covers/${entry.kind}/${entry.slug}-store-`;
	if (gallery.some((url) => url.includes(own))) {
		return 0;
	}
	return entry.coverSource === "github-card"
		? MAX_SCREENSHOTS
		: MAX_SCREENSHOTS - gallery.length;
}

/**
 * The store step of one stored tool. Never throws: a store that does not
 * answer leaves the tool as it is. Answers with the listing it used.
 */
export async function addStorePictures(
	deps: Pick<PipelineDeps, "log" | "models">,
	entryId: unknown,
	services: StoreServices,
	reader: StoreReader = publicStoreReader
): Promise<StoreListing | null> {
	try {
		const entry: StoreEntry | null = await deps.models.Entry.findById(entryId)
			.select(FIELDS)
			.lean();
		if (entry?.kind !== "tool" || NOT_THE_APP.includes(entry.slug)) {
			return null;
		}
		const listing = await findListing(entry, reader);
		if (!listing) {
			return null;
		}
		const room = freePlaces(entry);
		const pictures =
			room > 0 ? await storeCopies(entry, listing, room, services) : [];
		const update = storeUpdate(entry, pictures);
		if (update) {
			// The cover is part of the filter: one that a person set in the
			// meantime is not replaced.
			await deps.models.Entry.updateOne(
				{ _id: entry._id, ogImage: entry.ogImage ?? null },
				update,
				{ timestamps: false }
			);
		}
		deps.log(
			`store pictures: ${entry.slug} ${listing.store} "${listing.name.slice(0, 60)}" +${pictures.length}`
		);
		return listing;
	} catch (error) {
		deps.log(`store pictures: kept ${String(entryId)}: ${short(error)}`);
		return null;
	}
}

export interface StorePicturesOptions {
	limit?: number;
	/** Tools to pass over, for a run in parts. */
	skip?: number;
	write?: boolean;
}

/** The tools that still have a free place and a website, oldest first. */
export const STORE_PICTURES_QUERY = {
	kind: "tool",
	status: "published",
	homepageUrl: {
		$regex: "^https://",
		$not: /^https:\/\/(www\.)?github\.com\//,
	},
	[`screenshots.${MAX_SCREENSHOTS - 1}`]: { $exists: false },
	categories: { $ne: APP_CATEGORY },
	slug: { $nin: [...NOT_THE_APP] },
} as const;

/** `bun run bulk store-pictures`: the step for tools that are stored already. */
export async function runStorePictures(
	deps: Pick<PipelineDeps, "connect" | "covers" | "log" | "models">,
	options: StorePicturesOptions,
	reader: StoreReader = publicStoreReader,
	pause: () => Promise<unknown> = () => sleep(PAUSE_MS)
): Promise<{ checked: number; found: number }> {
	await deps.connect();
	if (options.write && !deps.covers) {
		throw new Error("store-pictures --write needs the picture storage (R2)");
	}
	let query = deps.models.Entry.find(STORE_PICTURES_QUERY)
		.select(FIELDS)
		.sort({ createdAt: 1, _id: 1 });
	if (options.skip) {
		query = query.skip(options.skip);
	}
	if (options.limit) {
		query = query.limit(options.limit);
	}
	const rows: StoreEntry[] = await query.lean();
	let found = 0;
	for (const [index, row] of rows.entries()) {
		if (index > 0) {
			await pause();
		}
		if (options.write && deps.covers) {
			found += (await addStorePictures(deps, row._id, deps.covers, reader))
				? 1
				: 0;
			continue;
		}
		const listing = await findListing(row, reader).catch(() => null);
		if (listing) {
			found++;
			deps.log(
				`store pictures (only looking): ${row.slug} ${listing.store} "${listing.name.slice(0, 60)}" ${listing.pictures.length} pictures`
			);
		}
	}
	deps.log(
		`store pictures: ${rows.length} tools looked at, ${found} with an app`
	);
	return { checked: rows.length, found };
}

/** The command of standalone-commands.ts. */
export async function runStorePicturesCommand(
	options: StorePicturesOptions
): Promise<number> {
	await runStorePictures(await loadPipelineDeps(), options);
	return 0;
}
