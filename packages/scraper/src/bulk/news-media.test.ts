import { describe, expect, it } from "bun:test";
import { picture } from "./news-image.fixtures.ts";
import type { NewsImageDeps } from "./news-image.ts";
import { findNewsMedia, newsMediaUpdate } from "./news-media.ts";

const STORY = { _id: "n1", sourceUrl: "https://acme.dev/blog/launch" };
const NOW = new Date("2026-12-01T00:00:00Z");

/** A source with this page; a picture is there when `pictures` names it. */
function source(html: string, pictures: Record<string, [number, number]>) {
	const uploads: string[] = [];
	const deps: NewsImageDeps = {
		countOrigin: () => Promise.resolve(0),
		fetchBytes: (async (url: string) => {
			const size = pictures[url];
			if (!size) {
				throw new Error("HTTP 404");
			}
			return { bytes: await picture(...size) };
		}) as unknown as NewsImageDeps["fetchBytes"],
		fetchHtml: (url) => Promise.resolve({ html, url }),
		markSiteDefault: () => Promise.resolve(),
		upload: (_bytes, key) => {
			uploads.push(key);
			return Promise.resolve(`https://images.example.com/${key}`);
		},
	};
	return { deps, uploads };
}

describe("findNewsMedia", () => {
	it("keeps every picture and the video of a story, the video first", async () => {
		const { deps, uploads } = source(
			`<meta property="og:image" content="https://acme.dev/images/launch.png">
			<article>
				<video src="https://acme.dev/demo.mp4" poster="https://acme.dev/still.png"></video>
				<img src="https://acme.dev/a.png" width="900">
				<img src="https://acme.dev/b.png" width="900">
			</article>`,
			{
				"https://acme.dev/a.png": [900, 500],
				"https://acme.dev/b.png": [900, 510],
				"https://acme.dev/images/launch.png": [1200, 630],
				"https://acme.dev/still.png": [1280, 720],
			}
		);
		const result = await findNewsMedia(STORY, deps);
		expect(result.kind).toBe("stored");
		expect(result.media?.map((piece) => piece.kind)).toEqual([
			"video",
			"image",
			"image",
			"image",
		]);
		expect(result.media?.[0]).toMatchObject({
			height: 720,
			poster: "https://images.example.com/news/n1-v1.png",
			url: "https://acme.dev/demo.mp4",
			width: 1280,
		});
		expect(uploads).toContain("news/n1-v1.png");
	});

	it("takes the size of a video from its file, before the page and the still", async () => {
		const { deps } = source(
			`<article>
				<video src="https://acme.dev/tall.mp4" width="640" height="360" poster="https://acme.dev/still.png"></video>
				<video src="https://acme.dev/silent.mp4" width="640" height="360"></video>
			</article>`,
			{ "https://acme.dev/still.png": [1280, 720] }
		);
		const asked: string[] = [];
		const result = await findNewsMedia(STORY, {
			...deps,
			videoShape: (url) => {
				asked.push(url);
				return Promise.resolve(
					url.endsWith("tall.mp4") ? { height: 1920, width: 1080 } : undefined
				);
			},
		});
		expect(asked).toEqual([
			"https://acme.dev/tall.mp4",
			"https://acme.dev/silent.mp4",
		]);
		expect(result.media?.[0]).toMatchObject({ height: 1920, width: 1080 });
		expect(result.media?.[1]).toMatchObject({ height: 360, width: 640 });
	});

	it("gives a story with only a video that video's still as its picture", async () => {
		const { deps } = source(
			`<article><video src="https://acme.dev/demo.mp4" poster="https://acme.dev/still.png"></video></article>`,
			{ "https://acme.dev/still.png": [1280, 720] }
		);
		const result = await findNewsMedia(STORY, deps);
		expect(result).toMatchObject({
			image: "https://images.example.com/news/n1-v1.png",
			kind: "stored",
			source: "article",
		});
		expect(result.media).toHaveLength(1);
	});

	it("does not show the still of a video a second time as a picture", async () => {
		const { deps, uploads } = source(
			`<meta property="og:image" content="https://acme.dev/images/launch.png">
			<meta property="og:video" content="https://acme.dev/demo.mp4">`,
			{ "https://acme.dev/images/launch.png": [1200, 630] }
		);
		const result = await findNewsMedia(STORY, deps);
		expect(result.media).toHaveLength(1);
		expect(result.media?.[0]?.kind).toBe("video");
		expect(uploads).toHaveLength(1);
	});

	it("keeps the video of a page whose pictures cannot be read", async () => {
		const { deps } = source(
			`<article><video src="https://acme.dev/demo.mp4"></video></article>`,
			{}
		);
		const result = await findNewsMedia(STORY, deps);
		expect(result.kind).toBe("skip");
		const update = newsMediaUpdate(result, NOW);
		expect(update.$set).toMatchObject({
			media: [{ kind: "video", url: "https://acme.dev/demo.mp4" }],
			mediaCheckedAt: NOW,
		});
		expect(update.$unset).not.toHaveProperty("media");
	});

	it("stores nothing in a dry run", async () => {
		const { deps, uploads } = source(
			`<meta property="og:image" content="https://acme.dev/images/launch.png">
			<meta property="og:video" content="https://acme.dev/demo.mp4">`,
			{ "https://acme.dev/images/launch.png": [1200, 630] }
		);
		await findNewsMedia(STORY, deps, { dryRun: true });
		expect(uploads).toEqual([]);
	});
});
