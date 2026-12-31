import { describe, expect, it } from "bun:test";
import {
	allStoryMedia,
	embedOf,
	embedPageUrl,
	embedPlayerUrl,
	embedViewerUrl,
	isVideoFile,
	linkedVideos,
	MEDIA_MAX,
	postMedia,
	storyMedia,
} from "./media";

describe("embedOf", () => {
	it("reads YouTube watch, short, shorts and embed addresses", () => {
		const id = "dQw4w9WgXcQ";
		for (const url of [
			`https://www.youtube.com/watch?v=${id}`,
			`https://youtu.be/${id}`,
			`https://m.youtube.com/shorts/${id}?feature=share`,
			`https://www.youtube-nocookie.com/embed/${id}`,
		]) {
			expect(embedOf(url)).toEqual({ id, provider: "youtube" });
		}
	});

	it("reads Vimeo addresses", () => {
		expect(embedOf("https://vimeo.com/76979871")).toEqual({
			id: "76979871",
			provider: "vimeo",
		});
		expect(embedOf("https://player.vimeo.com/video/76979871")).toEqual({
			id: "76979871",
			provider: "vimeo",
		});
	});

	it("leaves other pages, broken ids and other schemes alone", () => {
		expect(embedOf("https://www.youtube.com/channel/abc")).toBeUndefined();
		expect(embedOf("https://youtu.be/short")).toBeUndefined();
		expect(embedOf("https://example.com/watch?v=dQw4w9WgXcQ")).toBeUndefined();
		expect(embedOf("javascript:alert(1)")).toBeUndefined();
		expect(embedOf(undefined)).toBeUndefined();
	});
});

describe("embedPlayerUrl", () => {
	const embed = { id: "dQw4w9WgXcQ", provider: "youtube" as const };

	it("plays muted and looped in a card", () => {
		const url = new URL(embedPlayerUrl(embed, false));
		expect(url.hostname).toBe("www.youtube-nocookie.com");
		expect(url.searchParams.get("mute")).toBe("1");
		expect(url.searchParams.get("playlist")).toBe(embed.id);
	});

	it("plays with sound and controls when opened", () => {
		const url = new URL(embedPlayerUrl(embed, true));
		expect(url.searchParams.get("mute")).toBe("0");
		expect(url.searchParams.get("controls")).toBe("1");
		expect(url.searchParams.has("playlist")).toBe(false);
	});
});

describe("embedViewerUrl", () => {
	it("shows controls and never starts by itself", () => {
		const youtube = new URL(
			embedViewerUrl({ id: "dQw4w9WgXcQ", provider: "youtube" })
		);
		expect(youtube.pathname).toBe("/embed/dQw4w9WgXcQ");
		expect(youtube.searchParams.get("autoplay")).toBe("0");
		expect(youtube.searchParams.get("controls")).toBe("1");
		const vimeo = new URL(embedViewerUrl({ id: "123456", provider: "vimeo" }));
		expect(vimeo.hostname).toBe("player.vimeo.com");
		expect(vimeo.searchParams.get("autoplay")).toBe("0");
	});
});

describe("embedPageUrl", () => {
	it("starts muted and keeps the provider's controls", () => {
		const youtube = new URL(
			embedPageUrl({ id: "dQw4w9WgXcQ", provider: "youtube" })
		).searchParams;
		expect(youtube.get("autoplay")).toBe("1");
		expect(youtube.get("mute")).toBe("1");
		expect(youtube.get("controls")).toBe("1");
		const vimeo = new URL(embedPageUrl({ id: "123456", provider: "vimeo" }))
			.searchParams;
		expect(vimeo.get("muted")).toBe("1");
		expect(vimeo.has("background")).toBe(false);
	});
});

describe("isVideoFile", () => {
	it("knows video files by their ending", () => {
		expect(isVideoFile("https://cdn.example.com/a/clip.mp4?x=1")).toBe(true);
		expect(isVideoFile("https://cdn.example.com/a/live.m3u8")).toBe(true);
		expect(isVideoFile("https://cdn.example.com/a/photo.jpg")).toBe(false);
	});
});

describe("storyMedia", () => {
	const base = {
		sourceUrl: "https://example.com/story",
		title: "Patch notes",
	};

	it("uses a story's own media list, without duplicates and up to the cap", () => {
		const media = Array.from({ length: MEDIA_MAX + 2 }, (_, index) => ({
			kind: "image" as const,
			url: `https://example.com/${index % (MEDIA_MAX + 1)}.jpg`,
		}));
		const items = storyMedia({ ...base, media });
		expect(items).toHaveLength(MEDIA_MAX);
		expect(new Set(items.map((item) => item.url)).size).toBe(MEDIA_MAX);
		expect(items[0]?.alt).toBe("Patch notes");
	});

	it("gives a story's own page the whole list", () => {
		const media = Array.from({ length: MEDIA_MAX + 6 }, (_, index) => ({
			kind: "image" as const,
			url: `https://example.com/${index}.jpg`,
		}));
		expect(allStoryMedia({ ...base, media })).toHaveLength(MEDIA_MAX + 6);
	});

	it("gives listed videos a 16:9 frame when no size is stored", () => {
		const [video] = storyMedia({
			...base,
			media: [{ kind: "video", url: "https://example.com/clip.mp4" }],
		});
		expect(video).toMatchObject({ height: 720, kind: "video", width: 1280 });
	});

	it("gives a leading video without a still the story's picture", () => {
		const image = "https://example.com/still.jpg";
		const clip = { kind: "video" as const, url: "https://example.com/a.mp4" };
		const [first, second] = storyMedia({
			...base,
			image,
			media: [clip, { ...clip, url: "https://example.com/b.mp4" }],
		});
		expect(first).toMatchObject({ kind: "video", poster: image });
		expect(second?.poster).toBeUndefined();

		const poster = "https://example.com/own.jpg";
		const [own] = storyMedia({ ...base, image, media: [{ ...clip, poster }] });
		expect(own?.poster).toBe(poster);
	});

	it("leads an older story from a YouTube video with that video", () => {
		const [first, ...rest] = storyMedia({
			...base,
			image: "https://example.com/still.jpg",
			sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
		});
		expect(rest).toHaveLength(0);
		expect(first).toMatchObject({
			kind: "embed",
			poster: "https://example.com/still.jpg",
		});
	});

	it("leads an older story with its picture, or nothing", () => {
		expect(
			storyMedia({ ...base, image: "https://example.com/a.jpg" })
		).toMatchObject([{ kind: "image", url: "https://example.com/a.jpg" }]);
		expect(storyMedia(base)).toEqual([]);
	});

	it("drops listed media with an unusable address", () => {
		expect(
			storyMedia({ ...base, media: [{ kind: "image", url: "not a link" }] })
		).toEqual([]);
	});
});

describe("linkedVideos and postMedia", () => {
	it("finds up to two linked videos, once each, past trailing punctuation", () => {
		const body = [
			"Watch https://youtu.be/dQw4w9WgXcQ.",
			"Again https://www.youtube.com/watch?v=dQw4w9WgXcQ",
			"and https://vimeo.com/76979871!",
			"and https://youtu.be/aaaaaaaaaaa",
		].join(" ");
		const found = linkedVideos(body);
		expect(found.map((item) => item.url)).toEqual([
			"https://youtu.be/dQw4w9WgXcQ",
			"https://vimeo.com/76979871",
		]);
	});

	it("puts a post's photos first, then its videos", () => {
		const items = postMedia(
			[
				{
					alt: "Map",
					height: 600,
					url: "https://cdn.example.com/a.png",
					width: 800,
				},
			],
			"Clip: https://youtu.be/dQw4w9WgXcQ"
		);
		expect(items.map((item) => item.kind)).toEqual(["image", "embed"]);
	});
});
