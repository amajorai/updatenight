import type { NewsMedia } from "@updatenight/types/news";
import {
	githubRepoFromImage,
	isGithubCardCopy,
} from "@updatenight/ui/components/entry-card-media";
import { listedMedia, type StackMedia } from "@/src/lib/media";

/** What an entry has to show, on its page and on its feed row. */
interface MediaEntry {
	media?: NewsMedia[];
	name: string;
	ogImage?: string | null;
	screenshots?: string[];
}

/**
 * Our cover copies of the og picture and the README pictures of the source.
 * The covers stage adds a version to the address (`acme-og.png?v=...`).
 */
const SOURCE_COPY_RE = /\/covers\/[^?#]+-(?:og|readme|card)\.\w+(?:[?#]|$)/i;

/** Our copy of the website's share picture. */
const SHARE_COPY_RE = /\/covers\/[^?#]+-og\.\w+(?:[?#]|$)/i;

/** A picture that sites make for links to them, by its usual names. */
const SHARE_PICTURE_RE =
	/(?:^|[/_-])(?:og|open-?graph|social|twitter|share)(?:[_-]?(?:image|img|card|preview|banner))?(?:[_-][\w-]*)?\.\w+(?:[?#]|$)/i;

function originOf(url: string): string | undefined {
	try {
		return new URL(url).origin;
	} catch {
		return;
	}
}

/**
 * Whether a catalog picture is one the source list has already: its original
 * address at the source, or the copy the covers stage made of it. Our photo
 * of the live page and a picture an editor uploaded are neither.
 */
function isFromSource(src: string, store: string | undefined): boolean {
	return originOf(src) !== store || SOURCE_COPY_RE.test(src);
}

/**
 * Every picture and video of an entry: the videos first, then the catalog's
 * own pictures, then the pictures of its website and README. GitHub's
 * generated preview cards are left out, and no picture is there twice.
 */
export function entryMedia(entry: MediaEntry): StackMedia[] {
	const listed = listedMedia(entry.media);
	const pictures = listed.filter((piece) => piece.kind === "image");
	const [first] = pictures;
	const store = first ? originOf(first.url) : undefined;
	const gallery = [entry.ogImage, ...(entry.screenshots ?? [])];
	// Without a source list: our copy of the share picture, and its original at
	// the website, which can have been drawn again since.
	const copy = gallery.find((src) => src && SHARE_COPY_RE.test(src));
	const isShareOriginal = (src: string) =>
		copy
			? originOf(src) !== originOf(copy) && SHARE_PICTURE_RE.test(src)
			: false;
	const catalog = gallery.flatMap((src): StackMedia[] => {
		if (!src || githubRepoFromImage(src) || isGithubCardCopy(src)) {
			return [];
		}
		const isRepeated = first ? isFromSource(src, store) : isShareOriginal(src);
		return isRepeated
			? []
			: [{ alt: "", height: 0, kind: "image", url: src, width: 0 }];
	});
	const seen = new Set<string>();
	return [
		...listed.filter((piece) => piece.kind !== "image"),
		...catalog,
		...pictures,
	]
		.filter((piece) => {
			if (seen.has(piece.url)) {
				return false;
			}
			seen.add(piece.url);
			return true;
		})
		.map((piece) => ({
			...piece,
			alt:
				piece.alt ||
				`A ${piece.kind === "image" ? "picture" : "video"} of ${entry.name}`,
		}));
}
