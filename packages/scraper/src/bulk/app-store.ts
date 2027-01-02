/**
 * The app store listing of a product: found on its own website, then read
 * from Apple's public lookup (JSON, no key) or from the Google Play page.
 * Every address goes through the guarded fetch, and a listing only counts
 * when it is clearly the product's own app.
 */
import { attribute, readPageMeta, safeImageUrl } from "./page-text.ts";

export type StoreName = "app-store" | "google-play";

export interface StoreLink {
	id: string;
	/** The website itself says it is its app (Apple's smart banner tag). */
	own: boolean;
	store: StoreName;
}

export interface StoreListing {
	name: string;
	/** Screenshots, large, in the order of the store. */
	pictures: string[];
	/** The website the store shows for the seller, when it has one. */
	site?: string;
	store: StoreName;
}

export interface StoreReader {
	fetchHtml: (url: string) => Promise<StorePage>;
	/** The JSON text of Apple's lookup. */
	fetchJson: (url: string) => Promise<string>;
}

export interface StorePage {
	html: string;
	url: string;
}

/** Longest side of a picture asked from a store. */
const PICTURE_SIDE = 1200;
const APPLE_HOSTS = new Set(["apps.apple.com", "itunes.apple.com"]);
const APPLE_ID_RE = /^\d{5,12}$/;
const APPLE_PATH_RE = /\/id(\d{5,12})\/?$/;
const APPLE_BANNER_RE = /(?:^|,)\s*app-id\s*=\s*(\d{5,12})\b/;
const APPLE_PICTURE_HOST = ".mzstatic.com";
const LAST_SEGMENT_RE = /\/[^/]+$/;
const PLAY_HOST = "play.google.com";
const PLAY_PATH = "/store/apps/details";
const PLAY_ID_RE = /^[a-z]\w*(?:\.[a-z]\w*){1,9}$/i;
const PLAY_PICTURE_HOST = "play-lh.googleusercontent.com";
const PLAY_TITLE_END_RE = / - Apps on Google Play$/;
const PLAY_SHOT_ALT_RE = /^screenshot\b/i;
// No "<" inside a tag, so a page of open brackets is read once, not again
// from every bracket.
const LINK_TAG_RE = /<a\b[^<>]*>/gi;
const META_TAG_RE = /<meta\b[^<>]*>/gi;
const IMAGE_TAG_RE = /<img\b[^<>]*>/gi;
const NAME_END_RE = /\s[-|]\s|[:\u2013\u2014|]/;
const NOT_WORD_RE = /[^\p{L}\p{N}]+/gu;
const WWW_RE = /^www\./;
/** The code that tells two tools of one name apart, as in "acme-1a2b3c". */
const SLUG_CODE_RE = /-(?=[a-z]*\d)[a-z\d]{6}$/;
/** Shorter names must be equal; from here the start of the name is enough. */
const MIN_PREFIX = 4;

/** The app a store address names, or null for any other address. */
export function storeLink(value: string | undefined): StoreLink | null {
	let url: URL;
	try {
		url = new URL(value ?? "");
	} catch {
		return null;
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") {
		return null;
	}
	const host = url.hostname.toLowerCase();
	if (APPLE_HOSTS.has(host)) {
		const id = APPLE_PATH_RE.exec(url.pathname)?.[1];
		return id ? { store: "app-store", id, own: false } : null;
	}
	if (host === PLAY_HOST && url.pathname === PLAY_PATH) {
		const id = url.searchParams.get("id") ?? "";
		return PLAY_ID_RE.test(id)
			? { store: "google-play", id, own: false }
			: null;
	}
	return null;
}

function bannerApp(html: string): StoreLink | null {
	for (const tag of html.match(META_TAG_RE) ?? []) {
		if (attribute(tag, "name")?.toLowerCase() !== "apple-itunes-app") {
			continue;
		}
		const id = APPLE_BANNER_RE.exec(attribute(tag, "content") ?? "")?.[1];
		if (id) {
			return { store: "app-store", id, own: true };
		}
	}
	return null;
}

/**
 * The apps a website points at, at most one per store. A page that links to
 * several apps of one store is a list or an article, so it names none.
 */
export function storeLinksOf(page: StorePage): StoreLink[] {
	const found: Record<StoreName, Map<string, StoreLink>> = {
		"app-store": new Map(),
		"google-play": new Map(),
	};
	for (const tag of page.html.match(LINK_TAG_RE) ?? []) {
		const href = attribute(tag, "href");
		const link = href ? storeLink(href) : null;
		if (link) {
			found[link.store].set(link.id, link);
		}
	}
	const banner = bannerApp(page.html);
	const apple = banner ? [banner] : [...found["app-store"].values()];
	const play = [...found["google-play"].values()];
	return [apple, play].flatMap((links) => (links.length === 1 ? links : []));
}

function onHost(value: string, matches: (host: string) => boolean) {
	const safe = safeImageUrl(value, "https://invalid.invalid");
	const url = safe ? new URL(safe) : null;
	return url && matches(url.hostname) ? url : null;
}

function strings(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

/** Apple names the size in the last part of the address. */
function applePictures(values: readonly string[]): string[] {
	return values.flatMap((value) => {
		const url = onHost(value, (host) => host.endsWith(APPLE_PICTURE_HOST));
		if (!url) {
			return [];
		}
		const path = url.pathname.replace(
			LAST_SEGMENT_RE,
			`/${PICTURE_SIDE}x${PICTURE_SIDE}bb.jpg`
		);
		return [`${url.origin}${path}`];
	});
}

/** The listing in an answer of Apple's lookup, or null when it has none. */
export function parseAppleLookup(json: string): StoreListing | null {
	let data: { results?: unknown };
	try {
		data = JSON.parse(json);
	} catch {
		return null;
	}
	const app: Record<string, unknown> | undefined = Array.isArray(data?.results)
		? data.results[0]
		: undefined;
	if (app?.wrapperType !== "software" || typeof app.trackName !== "string") {
		return null;
	}
	const phone = applePictures(strings(app.screenshotUrls));
	return {
		store: "app-store",
		name: app.trackName,
		pictures:
			phone.length > 0 ? phone : applePictures(strings(app.ipadScreenshotUrls)),
		...(typeof app.sellerUrl === "string" ? { site: app.sellerUrl } : {}),
	};
}

/** Google names the size after the last "=" of the address. */
function playPictures(html: string): string[] {
	const pictures = new Set<string>();
	for (const tag of html.match(IMAGE_TAG_RE) ?? []) {
		if (!PLAY_SHOT_ALT_RE.test(attribute(tag, "alt") ?? "")) {
			continue;
		}
		const src = attribute(tag, "src") ?? "";
		const url = onHost(src, (host) => host === PLAY_PICTURE_HOST);
		const file = url?.pathname.split("=")[0];
		if (url && file) {
			pictures.add(`${url.origin}${file}=w${PICTURE_SIDE}-h${PICTURE_SIDE}`);
		}
	}
	return [...pictures];
}

/** The listing on a Google Play page, or null when the page is not one. */
export function parsePlayPage(page: StorePage): StoreListing | null {
	const title = readPageMeta(page.html, page.url).title ?? "";
	if (!PLAY_TITLE_END_RE.test(title)) {
		return null;
	}
	return {
		store: "google-play",
		name: title.replace(PLAY_TITLE_END_RE, ""),
		pictures: playPictures(page.html),
	};
}

export async function readListing(
	link: StoreLink,
	reader: StoreReader
): Promise<StoreListing | null> {
	if (link.store === "app-store") {
		return APPLE_ID_RE.test(link.id)
			? parseAppleLookup(
					await reader.fetchJson(
						`https://itunes.apple.com/lookup?id=${link.id}&entity=software`
					)
				)
			: null;
	}
	const query = new URLSearchParams({ id: link.id, hl: "en", gl: "US" });
	return parsePlayPage(
		await reader.fetchHtml(`https://${PLAY_HOST}${PLAY_PATH}?${query}`)
	);
}

function compact(value: string): string {
	return value.normalize("NFKC").toLowerCase().replace(NOT_WORD_RE, "");
}

/**
 * "Acme: Notes & Tasks" in a store is the product with the slug "acme". The
 * other way round it is not: "Acme" is not the app of "acme-cli".
 */
export function sameProduct(slug: string, storeName: string): boolean {
	const product = compact(slug.replace(SLUG_CODE_RE, ""));
	const app = compact(storeName.split(NAME_END_RE)[0] ?? "");
	if (!(product && app)) {
		return false;
	}
	return (
		product === app || (product.length >= MIN_PREFIX && app.startsWith(product))
	);
}

function hostOf(value: string | undefined): string | null {
	try {
		return new URL(value ?? "").hostname.toLowerCase().replace(WWW_RE, "");
	} catch {
		return null;
	}
}

/**
 * Whether a listing is the product's own app: its website says so, the store
 * names that website as the seller's, or the names agree. Another app that a
 * website only links to never counts. A page inside a website can be about one
 * part of a bigger product, such as its font, so there only the names count.
 */
export function isOwnListing(
	link: StoreLink,
	listing: StoreListing,
	product: { slug: string; website?: string }
): boolean {
	if (sameProduct(product.slug, listing.name)) {
		return true;
	}
	if (product.website && new URL(product.website).pathname !== "/") {
		return false;
	}
	const website = hostOf(product.website);
	return link.own || (website !== null && website === hostOf(listing.site));
}
