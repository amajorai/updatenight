/**
 * The videos of a source, read from its page or its README: the `og:video`
 * and `twitter:player` tags, the `<video>` tags, and the YouTube and Vimeo
 * players of the text. Only addresses are read here; the pictures of a page
 * are in news-image-sources.ts.
 */
import { storyBody, youtubeVideoId } from "./news-image-sources.ts";
import { attribute, readPageMeta, safeImageUrl } from "./page-text.ts";

/**
 * Every video of a source is kept. This bound only stops a page that lists
 * videos by the hundred.
 */
export const SOURCE_VIDEOS_MAX = 12;
/** A video drawn narrower than this is an icon or a loader. */
const VIDEO_MIN_WIDTH = 240;

const META_TAG_RE = /<meta\b[^>]*>/gi;
const VIDEO_META_RE =
	/^(?:og:video(?::url|:secure_url)?|twitter:player(?::stream)?)$/i;
const VIDEO_TAG_RE = /<video\b[^>]*>(?:[\s\S]*?<\/video>)?/gi;
const FIRST_TAG_RE = /^<[^>]*>/;
const SOURCE_TAG_RE = /<source\b[^>]*>/gi;
const IFRAME_TAG_RE = /<iframe\b[^>]*>/gi;
const COMMENT_RE = /<!--[\s\S]*?-->/g;
const VIDEO_FILE_RE = /\.(?:mp4|m4v|webm|mov|m3u8)$/i;
const MP4_RE = /\.(?:mp4|m4v)$/i;
const NOCOOKIE_RE = /^(https:\/\/www\.youtube)-nocookie(\.com\/)/i;
const VIMEO_HOST_RE = /^(?:www\.|player\.)?vimeo\.com$/i;
const VIMEO_PATH_RE = /^\/(?:video\/)?(\d{5,12})\/?$/;
// GitHub signs these addresses for a few minutes only.
const SIGNED_HOST_RE = /^private-user-images\.githubusercontent\.com$/i;

const CRLF_RE = /\r\n?/g;
const CODE_BLOCK_RE = /^(```|~~~)[\s\S]*?^\1/gm;
// [![still](picture)](address) and <a href="address"><img></a>.
const MD_PICTURE_LINK_RE =
	/\[!\[[^\]]*\]\([^)]*\)\]\(\s*<?([^)\s>]+)>?[^)]*\)/g;
const HTML_PICTURE_LINK_RE = /<a\b[^>]*>\s*(?=<img\b)/gi;
// GitHub plays an uploaded video whose address stands alone on its line.
const LONE_UPLOAD_RE =
	/^[ \t]*(https:\/\/(?:github\.com\/user-attachments\/assets\/[\w-]+|(?:user-images\.githubusercontent\.com|github\.com\/[\w.-]+\/[\w.-]+\/assets)\/\S+))[ \t]*$/gm;
const PICTURE_FILE_RE = /\.(?:png|jpe?g|webp|gif|avif|svg)$/i;

/** One video of a source, before its still is stored. */
export interface SourceVideo {
	height?: number;
	/** A file the source serves, or the page of a YouTube or Vimeo video. */
	kind: "embed" | "video";
	/** Where its still may be, best one first. */
	posters: string[];
	url: string;
	width?: number;
}

function pathOf(url: string): string {
	return new URL(url).pathname;
}

/** The YouTube or Vimeo video behind an address, by its plain web address. */
export function embedVideo(address: string): SourceVideo | undefined {
	const youtube = youtubeVideoId(address.replace(NOCOOKIE_RE, "$1$2"));
	if (youtube) {
		return {
			kind: "embed",
			posters: ["maxresdefault", "hqdefault"].map(
				(name) => `https://i.ytimg.com/vi/${youtube}/${name}.jpg`
			),
			url: `https://www.youtube.com/watch?v=${youtube}`,
		};
	}
	const url = new URL(address);
	const vimeo = VIMEO_HOST_RE.test(url.hostname)
		? VIMEO_PATH_RE.exec(url.pathname)?.[1]
		: undefined;
	// An unlisted video ("h") plays only on the sites its owner allows.
	return vimeo && !url.searchParams.has("h")
		? { kind: "embed", posters: [], url: `https://vimeo.com/${vimeo}` }
		: undefined;
}

function metaVideos(html: string, pageUrl: string): SourceVideo[] {
	const still = readPageMeta(html, pageUrl).image;
	return (html.match(META_TAG_RE) ?? []).flatMap((tag) => {
		const name = attribute(tag, "property") ?? attribute(tag, "name") ?? "";
		const url = VIDEO_META_RE.test(name)
			? safeImageUrl(attribute(tag, "content"), pageUrl)
			: undefined;
		if (!url) {
			return [];
		}
		const embed = embedVideo(url);
		if (embed) {
			return [embed];
		}
		// Any other player page is not a video we can show.
		return VIDEO_FILE_RE.test(pathOf(url))
			? [{ kind: "video" as const, posters: still ? [still] : [], url }]
			: [];
	});
}

function pixels(tag: string, name: string): number | undefined {
	const value = attribute(tag, name);
	const size = Number(value?.replace("px", ""));
	return Number.isInteger(size) && size > 0 ? size : undefined;
}

/** The files of a `<video>`, an mp4 first since every browser plays it. */
function videoFile(block: string, baseUrl: string): string | undefined {
	const own = FIRST_TAG_RE.exec(block)?.[0] ?? "";
	const files = [own, ...(block.match(SOURCE_TAG_RE) ?? [])].flatMap(
		(tag) => safeImageUrl(attribute(tag, "src"), baseUrl) ?? []
	);
	return files.find((file) => MP4_RE.test(pathOf(file))) ?? files[0];
}

function tagVideos(html: string, baseUrl: string): SourceVideo[] {
	return (html.match(VIDEO_TAG_RE) ?? []).flatMap((block) => {
		const own = FIRST_TAG_RE.exec(block)?.[0] ?? "";
		const width = pixels(own, "width");
		const height = pixels(own, "height");
		const url = videoFile(block, baseUrl);
		if (!url || SIGNED_HOST_RE.test(new URL(url).hostname)) {
			return [];
		}
		if (width && width < VIDEO_MIN_WIDTH) {
			return [];
		}
		const poster = safeImageUrl(attribute(own, "poster"), baseUrl);
		return [
			{
				kind: "video" as const,
				posters: poster ? [poster] : [],
				url,
				...(width && height ? { height, width } : {}),
			},
		];
	});
}

function frameVideos(html: string, baseUrl: string): SourceVideo[] {
	return (html.match(IFRAME_TAG_RE) ?? []).flatMap((tag) => {
		const url = safeImageUrl(attribute(tag, "src"), baseUrl);
		return (url && embedVideo(url)) || [];
	});
}

function linkedPlayers(addresses: string[], baseUrl: string): SourceVideo[] {
	return addresses.flatMap((address) => {
		const url = safeImageUrl(address, baseUrl);
		return (url && embedVideo(url)) || [];
	});
}

/** Pictures that open a YouTube or Vimeo video: how a README shows one. */
export function pictureLinkedVideos(
	text: string,
	baseUrl: string
): SourceVideo[] {
	return linkedPlayers(
		[
			...[...text.matchAll(MD_PICTURE_LINK_RE)].map((match) => match[1] ?? ""),
			...(text.match(HTML_PICTURE_LINK_RE) ?? []).map(
				(tag) => attribute(tag, "href") ?? ""
			),
		],
		baseUrl
	);
}

/** Each video once: a file is known by its path, whatever its query. */
export function distinctVideos(videos: SourceVideo[]): SourceVideo[] {
	const seen = new Set<string>();
	return videos
		.filter((video) => {
			const { host, pathname } = new URL(video.url);
			const key = video.kind === "video" ? `${host}${pathname}` : video.url;
			if (seen.has(key)) {
				return false;
			}
			seen.add(key);
			return true;
		})
		.slice(0, SOURCE_VIDEOS_MAX);
}

/**
 * The videos of a web page: the ones its tags name, then the ones in the
 * story's own text. `wholePage` reads the whole page when it marks no story,
 * as the home page of a tool does.
 */
export function pageVideos(
	html: string,
	pageUrl: string,
	{ wholePage = false }: { wholePage?: boolean } = {}
): SourceVideo[] {
	const page = html.replace(COMMENT_RE, " ");
	const body = storyBody(page) ?? (wholePage ? page : "");
	return distinctVideos([
		...metaVideos(page, pageUrl),
		...tagVideos(body, pageUrl),
		...frameVideos(body, pageUrl),
	]);
}

/**
 * The videos a README shows: its `<video>` tags, the uploads GitHub plays,
 * and the pictures that open a YouTube or Vimeo video. A plain link to a
 * video is a reference, not a part of the README.
 */
export function readmeVideos(markdown: string, rawBase: string): SourceVideo[] {
	const text = markdown
		.replace(CRLF_RE, "\n")
		.replace(CODE_BLOCK_RE, " ")
		.replace(COMMENT_RE, " ");
	const uploads = [...text.matchAll(LONE_UPLOAD_RE)].flatMap((match) => {
		const url = safeImageUrl(match[1], rawBase);
		return url && !PICTURE_FILE_RE.test(pathOf(url))
			? [{ kind: "video" as const, posters: [], url }]
			: [];
	});
	return distinctVideos([
		...tagVideos(text, rawBase),
		...uploads,
		...pictureLinkedVideos(text, rawBase),
	]);
}
