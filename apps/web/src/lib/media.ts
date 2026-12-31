/**
 * The pictures and videos a post or a news story leads with, in one shape
 * the media stack reads (components/community/attachment-carousel).
 *
 * A story that has its own media list uses it. An older story has one
 * picture at most; when its address is a YouTube or Vimeo video, that video
 * leads and the picture is its still. A post leads with its photos, then
 * the YouTube and Vimeo videos it links to.
 */

import type { NewsMedia } from "@updatenight/types/news";

export type MediaKind = NewsMedia["kind"];

/** A video provider whose player we embed. */
export type EmbedProvider = "vimeo" | "youtube";

export interface Embed {
	id: string;
	provider: EmbedProvider;
}

/** How many pieces of media one stack shows; the rest stay at the source. */
export const MEDIA_MAX = 6;
/** How many linked videos of a post join its photos. */
const POST_EMBEDS_MAX = 2;

const YOUTUBE_HOST_RE = /^(?:www\.|m\.|music\.)?youtube(?:-nocookie)?\.com$/i;
const YOUTUBE_PATH_RE = /^\/(?:shorts|live|embed)\/([\w-]{11})(?:[/?]|$)/;
const YOUTUBE_ID_RE = /^[\w-]{11}$/;
const VIMEO_HOST_RE = /^(?:www\.|player\.)?vimeo\.com$/i;
const VIMEO_PATH_RE = /^\/(?:video\/)?(\d{5,12})(?:[/?]|$)/;
const VIDEO_FILE_RE = /\.(?:mp4|m4v|webm|mov|m3u8)$/i;
const LINK_RE = /https?:\/\/[^\s<>()[\]"']+/gi;
const TRAILING_PUNCTUATION_RE = /[.,;:!?]+$/;

function parse(value: string | undefined): URL | undefined {
	if (!value) {
		return;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:"
			? url
			: undefined;
	} catch {
		return;
	}
}

/** The YouTube or Vimeo video an address points at, if it is one. */
export function embedOf(value: string | undefined): Embed | undefined {
	const url = parse(value);
	if (!url) {
		return;
	}
	const host = url.hostname.toLowerCase();
	if (host === "youtu.be") {
		const id = url.pathname.slice(1).split("/")[0] ?? "";
		return YOUTUBE_ID_RE.test(id) ? { id, provider: "youtube" } : undefined;
	}
	if (YOUTUBE_HOST_RE.test(host)) {
		const id =
			url.pathname === "/watch"
				? (url.searchParams.get("v") ?? "")
				: (YOUTUBE_PATH_RE.exec(url.pathname)?.[1] ?? "");
		return YOUTUBE_ID_RE.test(id) ? { id, provider: "youtube" } : undefined;
	}
	if (VIMEO_HOST_RE.test(host)) {
		const id = VIMEO_PATH_RE.exec(url.pathname)?.[1];
		return id ? { id, provider: "vimeo" } : undefined;
	}
	return;
}

/** Whether an address is a video file the browser plays by itself. */
export function isVideoFile(value: string | undefined): boolean {
	const url = parse(value);
	return Boolean(url && VIDEO_FILE_RE.test(url.pathname));
}

/**
 * The provider's player for an embed. In a card it plays muted, looped and
 * without controls, as a moving picture; opened, it plays with sound and
 * its own controls.
 */
export function embedPlayerUrl(embed: Embed, opened: boolean): string {
	if (embed.provider === "youtube") {
		const params = new URLSearchParams({
			autoplay: "1",
			mute: opened ? "0" : "1",
			controls: opened ? "1" : "0",
			loop: opened ? "0" : "1",
			playsinline: "1",
			rel: "0",
			modestbranding: "1",
			iv_load_policy: "3",
			disablekb: opened ? "0" : "1",
		});
		if (!opened) {
			// A single video loops only when it is also its own playlist.
			params.set("playlist", embed.id);
		}
		return `https://www.youtube-nocookie.com/embed/${embed.id}?${params}`;
	}
	const params = new URLSearchParams({
		autoplay: "1",
		muted: opened ? "0" : "1",
		loop: opened ? "0" : "1",
		dnt: "1",
		title: "0",
		byline: "0",
		portrait: "0",
	});
	if (!opened) {
		params.set("background", "1");
	}
	return `https://player.vimeo.com/video/${embed.id}?${params}`;
}

/**
 * The player address for the viewer: its own controls, and nothing plays
 * until the reader presses play, so no sound starts by itself.
 */
export function embedViewerUrl(embed: Embed): string {
	if (embed.provider === "youtube") {
		const params = new URLSearchParams({
			autoplay: "0",
			controls: "1",
			playsinline: "1",
			rel: "0",
			modestbranding: "1",
			iv_load_policy: "3",
		});
		return `https://www.youtube-nocookie.com/embed/${embed.id}?${params}`;
	}
	const params = new URLSearchParams({
		autoplay: "0",
		dnt: "1",
		title: "0",
		byline: "0",
		portrait: "0",
	});
	return `https://player.vimeo.com/video/${embed.id}?${params}`;
}

/**
 * The player on an item's own page: it starts muted, as in a card, and has
 * the provider's controls, so the reader can turn the sound on or stop it.
 */
export function embedPageUrl(embed: Embed): string {
	const url = new URL(embedPlayerUrl(embed, false));
	if (embed.provider === "youtube") {
		url.searchParams.set("controls", "1");
		url.searchParams.set("disablekb", "0");
	} else {
		// Vimeo hides every control of a "background" player.
		url.searchParams.delete("background");
	}
	return url.href;
}

/** The still of an embed when nothing better is stored. */
export function embedPoster(embed: Embed): string | undefined {
	return embed.provider === "youtube"
		? `https://i.ytimg.com/vi/${embed.id}/hqdefault.jpg`
		: undefined;
}

/** The provider's name, for the label on a playing card. */
export function embedName(embed: Embed): string {
	return embed.provider === "youtube" ? "YouTube" : "Vimeo";
}

/** One piece of media as the stack draws it. */
export interface StackMedia {
	alt: string;
	/** Pixels, or 0 when unknown; the frame then takes 16:9 or the first photo's shape. */
	height: number;
	kind: MediaKind;
	poster?: string;
	url: string;
	width: number;
}

const VIDEO_WIDTH = 1280;
const VIDEO_HEIGHT = 720;

function fromNewsMedia(item: NewsMedia): StackMedia | undefined {
	if (!parse(item.url)) {
		return;
	}
	const moving = item.kind !== "image";
	return {
		alt: item.alt ?? "",
		height: item.height ?? (moving ? VIDEO_HEIGHT : 0),
		kind: item.kind,
		poster: item.poster,
		url: item.url,
		width: item.width ?? (moving ? VIDEO_WIDTH : 0),
	};
}

function embedMedia(url: string, poster?: string): StackMedia | undefined {
	const embed = embedOf(url);
	if (!embed) {
		return;
	}
	return {
		alt: "",
		height: VIDEO_HEIGHT,
		kind: "embed",
		poster: poster ?? embedPoster(embed),
		url,
		width: VIDEO_WIDTH,
	};
}

/** A story as the stack reads it: its media list, or what an older story has. */
export interface MediaStory {
	image?: string;
	media?: NewsMedia[];
	sourceUrl: string;
	title: string;
}

/** What a story from before media lists has: its video, else its picture. */
function olderStoryMedia(story: MediaStory): StackMedia[] {
	const video = embedMedia(story.sourceUrl, story.image);
	if (video) {
		return [video];
	}
	if (!story.image) {
		return [];
	}
	return [{ alt: "", height: 0, kind: "image", url: story.image, width: 0 }];
}

/** A stored media list as the stack reads it, without unusable addresses. */
export function listedMedia(list: NewsMedia[] | undefined): StackMedia[] {
	return (list ?? []).flatMap((item) => fromNewsMedia(item) ?? []);
}

/**
 * The list with the story's picture as the still of a leading video that has
 * none, so its card is never an empty box while the video does not play.
 */
function withLeadStill(
	[first, ...rest]: StackMedia[],
	image: string | undefined
): StackMedia[] {
	if (!first) {
		return [];
	}
	const bare = first.kind === "video" && !first.poster;
	return [bare ? { ...first, poster: image } : first, ...rest];
}

/**
 * Every picture and video of a story, for its own page. Duplicates (the same
 * address twice) are dropped.
 */
export function allStoryMedia(story: MediaStory): StackMedia[] {
	const listed = listedMedia(story.media);
	const items = listed.length
		? withLeadStill(listed, story.image)
		: olderStoryMedia(story);
	const seen = new Set<string>();
	return items
		.filter((item) => {
			if (seen.has(item.url)) {
				return false;
			}
			seen.add(item.url);
			return true;
		})
		.map((item) => ({ ...item, alt: item.alt || story.title }));
}

/** The media a story leads with in a list: never more than `MEDIA_MAX`. */
export function storyMedia(story: MediaStory): StackMedia[] {
	return allStoryMedia(story).slice(0, MEDIA_MAX);
}

/** The YouTube and Vimeo videos a post's text links to, first ones first. */
export function linkedVideos(body: string): StackMedia[] {
	const seen = new Set<string>();
	const found: StackMedia[] = [];
	for (const match of body.matchAll(LINK_RE)) {
		const url = match[0].replace(TRAILING_PUNCTUATION_RE, "");
		const embed = embedOf(url);
		if (!embed) {
			continue;
		}
		const key = `${embed.provider}:${embed.id}`;
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		const media = embedMedia(url);
		if (media) {
			found.push(media);
		}
		if (found.length >= POST_EMBEDS_MAX) {
			break;
		}
	}
	return found;
}

/** A post's photos, then the videos its text links to. */
export function postMedia(
	photos: { alt: string; height: number; url: string; width: number }[],
	body: string
): StackMedia[] {
	return [
		...photos.map((photo) => ({ ...photo, kind: "image" as const })),
		...linkedVideos(body),
	].slice(0, MEDIA_MAX);
}
