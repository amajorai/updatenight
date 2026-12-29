import { describe, expect, it } from "bun:test";
import {
	embedVideo,
	pageVideos,
	readmeVideos,
	SOURCE_VIDEOS_MAX,
} from "./page-media.ts";

const PAGE = "https://acme.dev/blog/launch";
const YOUTUBE = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

function urls(videos: { url: string }[]): string[] {
	return videos.map((video) => video.url);
}

describe("embedVideo", () => {
	it("keeps the plain address of a YouTube or Vimeo player", () => {
		expect(
			embedVideo("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0")
		).toEqual({
			kind: "embed",
			posters: [
				"https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg",
				"https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
			],
			url: YOUTUBE,
		});
		expect(embedVideo("https://player.vimeo.com/video/76979871")?.url).toBe(
			"https://vimeo.com/76979871"
		);
	});

	it("leaves out an unlisted Vimeo video and every other site", () => {
		expect(
			embedVideo("https://player.vimeo.com/video/76979871?h=abc123")
		).toBeUndefined();
		expect(embedVideo("https://example.com/watch?v=dQw4w9WgXcQ")).toBe(
			undefined
		);
	});
});

describe("pageVideos", () => {
	it("reads the video tags of the head, with the page's picture as the still", () => {
		const html = `<head>
			<meta property="og:image" content="/og.png">
			<meta property="og:video" content="https://cdn.acme.dev/launch.mp4">
			<meta property="og:video:secure_url" content="https://cdn.acme.dev/launch.mp4">
			<meta property="og:video:width" content="1280">
			<meta name="twitter:player" content="https://acme.dev/player.html">
		</head>`;
		expect(pageVideos(html, PAGE)).toEqual([
			{
				kind: "video",
				posters: ["https://acme.dev/og.png"],
				url: "https://cdn.acme.dev/launch.mp4",
			},
		]);
	});

	it("reads the videos and players of the story, an mp4 before a webm", () => {
		const html = `<article>
			<video width="1280" height="720" poster="/still.jpg">
				<source src="/demo.webm"><source src="/demo.mp4">
			</video>
			<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
			<iframe src="https://ads.example.com/frame"></iframe>
		</article>`;
		const videos = pageVideos(html, PAGE);
		expect(videos[0]).toEqual({
			height: 720,
			kind: "video",
			posters: ["https://acme.dev/still.jpg"],
			url: "https://acme.dev/demo.mp4",
			width: 1280,
		});
		expect(urls(videos)).toEqual(["https://acme.dev/demo.mp4", YOUTUBE]);
	});

	it("leaves out icons, signed addresses, comments and repeats", () => {
		const html = `<article>
			<video width="64" src="/spinner.mp4"></video>
			<video src="https://private-user-images.githubusercontent.com/1/a.mp4?jwt=x"></video>
			<!-- <video src="/old.mp4"></video> -->
			<video src="/demo.mp4?a=1"></video>
			<video src="/demo.mp4?a=2"></video>
		</article>`;
		expect(urls(pageVideos(html, PAGE))).toEqual([
			"https://acme.dev/demo.mp4?a=1",
		]);
	});

	it("reads a page without a marked story only when asked for the whole page", () => {
		const html = `<div><video src="/hero.mp4"></video></div>`;
		expect(pageVideos(html, "https://acme.dev/")).toEqual([]);
		expect(
			urls(pageVideos(html, "https://acme.dev/", { wholePage: true }))
		).toEqual(["https://acme.dev/hero.mp4"]);
	});

	it("stops at a bound on a page with videos by the hundred", () => {
		const many = Array.from(
			{ length: SOURCE_VIDEOS_MAX + 5 },
			(_, n) => `<video src="/v${n}.mp4"></video>`
		).join("");
		expect(pageVideos(`<article>${many}</article>`, PAGE)).toHaveLength(
			SOURCE_VIDEOS_MAX
		);
	});
});

describe("readmeVideos", () => {
	const BASE = "https://raw.githubusercontent.com/acme/tool/HEAD/";
	const UPLOAD = "https://github.com/user-attachments/assets/0a1b-2c3d";

	it("reads video tags, lone uploads and pictures that open a video", () => {
		const readme = [
			"# Tool",
			'<video src="docs/demo.mp4"></video>',
			"",
			UPLOAD,
			"",
			"[![Watch](docs/still.png)](https://youtu.be/dQw4w9WgXcQ)",
			'<a href="https://vimeo.com/76979871"><img src="docs/b.png"></a>',
		].join("\n");
		expect(urls(readmeVideos(readme, BASE))).toEqual([
			`${BASE}docs/demo.mp4`,
			UPLOAD,
			YOUTUBE,
			"https://vimeo.com/76979871",
		]);
	});

	it("takes no video from a plain link or a code block", () => {
		const readme = [
			`See the [talk](${YOUTUBE}).`,
			"```html",
			'<video src="docs/demo.mp4"></video>',
			"```",
			`Files at ${UPLOAD} too.`,
		].join("\n");
		expect(readmeVideos(readme, BASE)).toEqual([]);
	});
});
