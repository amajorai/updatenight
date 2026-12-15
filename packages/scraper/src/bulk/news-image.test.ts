import { describe, expect, it } from "bun:test";
import {
	jpegHeaderOnly,
	picture,
	pngHeaderOnly,
} from "./news-image.fixtures.ts";
import {
	findNewsImage,
	looksLikeJunkImage,
	looksLikeSiteCard,
	NEWS_IMAGE_MAX_PIXELS,
	type NewsImageDeps,
	prepareImage,
	SITE_DEFAULT_STORIES,
	sizeProblem,
} from "./news-image.ts";
import { TooLargeError } from "./news-image-fetch.ts";

describe("which pictures are no story pictures", () => {
	it("rejects logo, icon, avatar, default, placeholder, sprite names and SVG", () => {
		for (const url of [
			"https://e.com/assets/img/logo-new.webp",
			"https://e.com/favicon.png",
			"https://e.com/apple-touch-icon.png",
			"https://e.com/brand/social/docker-og-default.png",
			"https://e.com/uploads/verge-placeholder_f212b3.png?quality=90",
			"https://e.com/sprite.png",
			"https://e.com/avatars/123.jpg",
			"https://e.com/logos/x.jpg",
			"https://e.com/hero.svg",
			"https://pbs.twimg.com/profile_images/1/a.jpg",
		]) {
			expect(looksLikeJunkImage(url)).toBe(true);
		}
	});

	it("keeps story pictures, also under a Drupal default folder", () => {
		for (const url of [
			"https://e.com/sites/default/files/2026/launch.jpg",
			"https://e.com/blog/assets/harness-adapters/thumbnail.png",
			"https://images.ctfassets.net/a/b/c/perplexity-social.png?w=1600",
			"https://e.com/iconic-launch.jpg",
		]) {
			expect(looksLikeJunkImage(url)).toBe(false);
		}
	});

	it("calls a card at the root of the story's own site a site default below the home page", () => {
		expect(
			looksLikeSiteCard(
				"https://openrouter.ai/og.png",
				"https://openrouter.ai/announcements/zdr"
			)
		).toBe(true);
		expect(
			looksLikeSiteCard(
				"https://www.example.com/social-card.jpg",
				"https://example.com/blog/post"
			)
		).toBe(true);
		// The home page of a project keeps its card.
		expect(
			looksLikeSiteCard(
				"https://nginx2root.com/og.png",
				"https://nginx2root.com/"
			)
		).toBe(false);
		// A card per page, or on another host, is a story picture.
		expect(
			looksLikeSiteCard(
				"https://nginx2root.com/assets/og.03b1de4f.jpg",
				"https://nginx2root.com/post"
			)
		).toBe(false);
		expect(
			looksLikeSiteCard(
				"https://claude.com/blog/ship/opengraph-image/og",
				"https://claude.com/blog/ship"
			)
		).toBe(false);
		expect(
			looksLikeSiteCard("https://cdn.other.com/og.png", "https://e.com/post")
		).toBe(false);
	});

	it("skips a root site card without downloading it", async () => {
		const { deps, calls } = fakeDeps({
			html: `<meta property="og:image" content="https://e.com/og.png">`,
		});
		const result = await findNewsImage(
			{ _id: "n1", sourceUrl: "https://e.com/news/launch" },
			deps
		);
		expect(result).toEqual({
			kind: "skip",
			origin: "https://e.com/og.png",
			reason: "site-default",
		});
		expect(calls.bytes).toEqual([]);
	});

	it("rejects narrow, flat, small square and icon sized pictures", () => {
		expect(sizeProblem({ width: 399, height: 300 })).toBe("too-small");
		expect(sizeProblem({ width: 1200, height: 150 })).toBe("too-small");
		expect(sizeProblem({ width: 512, height: 512 })).toBe("logo");
		expect(sizeProblem({ width: 1200, height: 630 })).toBeUndefined();
		expect(sizeProblem({ width: 1080, height: 1080 })).toBeUndefined();
		expect(sizeProblem({ width: 480, height: 360 })).toBeUndefined();
	});

	it("measures downloaded bytes and refuses what is no picture", async () => {
		const ready = await prepareImage(await picture(1200, 630));
		expect(typeof ready).toBe("object");
		if (typeof ready === "object") {
			expect(ready.size).toEqual({ width: 1200, height: 630 });
			expect(ready.contentType).toBe("image/png");
			expect(ready.ext).toBe("png");
		}
		expect(await prepareImage(await picture(300, 200))).toBe("too-small");
		expect(await prepareImage(new TextEncoder().encode("<html>"))).toBe(
			"not-image"
		);
	});

	it("refuses more than 40 megapixels before any decode", () => {
		expect(NEWS_IMAGE_MAX_PIXELS).toBe(40_000_000);
		expect(sizeProblem({ width: 8000, height: 5000 })).toBeUndefined();
		expect(sizeProblem({ width: 8000, height: 5001 })).toBe("too-large");
		expect(sizeProblem({ width: 60_000, height: 60_000 })).toBe("too-large");
	});

	it("refuses a small file whose header declares a huge canvas", async () => {
		// 8000 x 8000 is under Bun.Image's own default limit, so only our cap
		// stops it; 60000 x 60000 would be 3.6 gigapixels.
		for (const [width, height] of [
			[8000, 8000],
			[60_000, 60_000],
			[2000, 30_000],
		] as const) {
			const png = pngHeaderOnly(width, height);
			expect(png.byteLength).toBeLessThan(100);
			expect(await prepareImage(png)).toBe("too-large");
		}
		expect(await prepareImage(jpegHeaderOnly(65_535, 65_535))).toBe(
			"too-large"
		);
		expect(await prepareImage(jpegHeaderOnly(7000, 7000))).toBe("too-large");
		// The same crafted header at a normal size is read, not refused.
		expect(typeof (await prepareImage(pngHeaderOnly(1200, 630)))).toBe(
			"object"
		);
	});

	it("turns a very wide picture into a 1200 px wide webp", async () => {
		const ready = await prepareImage(await picture(2400, 1260));
		expect(typeof ready).toBe("object");
		if (typeof ready === "object") {
			expect(ready.contentType).toBe("image/webp");
			expect(ready.ext).toBe("webp");
			expect(ready.size).toEqual({ width: 1200, height: 630 });
		}
	});
});

interface FakeOptions {
	html?: string;
	images?: Record<string, Uint8Array | Error>;
	json?: unknown;
	origins?: Record<string, number>;
	upload?: string | null;
}

function fakeDeps(options: FakeOptions) {
	const calls = {
		bytes: [] as string[],
		html: [] as string[],
		marked: [] as string[],
		uploads: [] as Array<{ key: string; type: string }>,
	};
	const deps: NewsImageDeps = {
		fetchHtml: (url) => {
			calls.html.push(url);
			if (options.html === undefined) {
				return Promise.reject(new Error("blocked"));
			}
			return Promise.resolve({ html: options.html, url });
		},
		fetchBytes: (url) => {
			calls.bytes.push(url);
			if (url.startsWith("https://api.fxtwitter.com/")) {
				return options.json === undefined
					? Promise.reject(new Error("down"))
					: Promise.resolve({
							bytes: new TextEncoder().encode(JSON.stringify(options.json)),
							contentType: "application/json",
							url,
						});
			}
			const image = options.images?.[url];
			if (!image || image instanceof Error) {
				return Promise.reject(image ?? new Error("404"));
			}
			return Promise.resolve({ bytes: image, contentType: "image/png", url });
		},
		upload: (_bytes, key, type) => {
			calls.uploads.push({ key, type });
			return Promise.resolve(
				options.upload === undefined
					? `https://images.example.com/${key}`
					: options.upload
			);
		},
		countOrigin: (origin) => Promise.resolve(options.origins?.[origin] ?? 0),
		markSiteDefault: (origin) => {
			calls.marked.push(origin);
			return Promise.resolve();
		},
	};
	return { deps, calls };
}

const PAGE = `<meta property="og:image" content="https://cdn.e.com/og.png"><meta name="twitter:image" content="https://cdn.e.com/tw.png">`;

describe("finding and storing the picture of one story", () => {
	it("stores the og picture under news/<id>", async () => {
		const { deps, calls } = fakeDeps({
			html: PAGE,
			images: { "https://cdn.e.com/og.png": await picture(1200, 630) },
		});
		const result = await findNewsImage(
			{ _id: "n1", sourceUrl: "https://e.com/post" },
			deps
		);
		expect(result).toEqual({
			kind: "stored",
			image: "https://images.example.com/news/n1.png",
			media: [
				{
					kind: "image",
					url: "https://images.example.com/news/n1.png",
					width: 1200,
					height: 630,
				},
			],
			origin: "https://cdn.e.com/og.png",
			size: { width: 1200, height: 630 },
			source: "og",
		});
		expect(calls.uploads).toEqual([{ key: "news/n1.png", type: "image/png" }]);
	});

	it("stores the article pictures after the lead, each picture once, four at most", async () => {
		const html = `${PAGE}<article><p>Intro</p>
			<img src="https://cdn.e.com/a1.png" width="1000">
			<img src="data:image/gif;base64,R0lGOD" data-src="/a2.png">
			<img src="https://cdn.e.com/same-as-og.png">
			<img src="https://cdn.e.com/a3.png">
			<img src="https://cdn.e.com/a4.png">
		</article>`;
		const { deps, calls } = fakeDeps({
			html,
			images: {
				"https://cdn.e.com/og.png": await picture(1200, 630),
				"https://cdn.e.com/a1.png": await picture(1000, 600),
				"https://e.com/a2.png": await picture(900, 500),
				"https://cdn.e.com/same-as-og.png": await picture(1200, 630),
				"https://cdn.e.com/a3.png": await picture(800, 450),
				"https://cdn.e.com/a4.png": await picture(820, 460),
			},
		});
		const result = await findNewsImage(
			{ _id: "n1", sourceUrl: "https://e.com/post" },
			deps
		);
		expect(calls.uploads.map((upload) => upload.key)).toEqual([
			"news/n1.png",
			"news/n1-2.png",
			"news/n1-3.png",
			"news/n1-4.png",
		]);
		expect(result.kind === "stored" && result.image).toBe(
			"https://images.example.com/news/n1.png"
		);
		expect(
			result.kind === "stored" &&
				result.media.map((piece) => [piece.url, piece.width])
		).toEqual([
			["https://images.example.com/news/n1.png", 1200],
			["https://images.example.com/news/n1-2.png", 1000],
			["https://images.example.com/news/n1-3.png", 900],
			["https://images.example.com/news/n1-4.png", 800],
		]);
		// The fourth picture fills the story, so the last one is never fetched.
		expect(calls.bytes).not.toContain("https://cdn.e.com/a4.png");
	});

	it("leaves out a near square article picture, mostly a person's portrait", async () => {
		const { deps, calls } = fakeDeps({
			html: `${PAGE}<article><img src="https://cdn.e.com/face.png"><img src="https://cdn.e.com/chart.png"></article>`,
			images: {
				"https://cdn.e.com/og.png": await picture(1200, 630),
				"https://cdn.e.com/face.png": await picture(900, 900),
				"https://cdn.e.com/chart.png": await picture(1000, 560),
			},
		});
		const result = await findNewsImage(
			{ _id: "n1", sourceUrl: "https://e.com/post" },
			deps
		);
		expect(calls.uploads.map((upload) => upload.key)).toEqual([
			"news/n1.png",
			"news/n1-2.png",
		]);
		expect(
			result.kind === "stored" && result.media.map((piece) => piece.width)
		).toEqual([1200, 1000]);
	});

	it("keeps one picture for a YouTube video, so the web still plays it", async () => {
		const { deps, calls } = fakeDeps({
			images: {
				"https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg": await picture(
					1280,
					720
				),
				"https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg": await picture(
					480,
					360
				),
			},
		});
		const result = await findNewsImage(
			{ _id: "y1", sourceUrl: "https://youtu.be/dQw4w9WgXcQ" },
			deps
		);
		expect(calls.uploads).toHaveLength(1);
		expect(result.kind === "stored" && result.media).toHaveLength(1);
	});

	it("falls back to twitter:image when the og picture is too small", async () => {
		const { deps } = fakeDeps({
			html: PAGE,
			images: {
				"https://cdn.e.com/og.png": await picture(200, 200),
				"https://cdn.e.com/tw.png": await picture(1000, 500),
			},
		});
		const result = await findNewsImage(
			{ _id: "n1", sourceUrl: "https://e.com/post" },
			deps
		);
		expect(result.kind).toBe("stored");
		expect(result.kind === "stored" && result.source).toBe("twitter");
	});

	it("reports the first reason when no candidate is good", async () => {
		const { deps, calls } = fakeDeps({
			html: PAGE,
			images: { "https://cdn.e.com/tw.png": await picture(100, 100) },
		});
		const result = await findNewsImage(
			{ _id: "n1", sourceUrl: "https://e.com/post" },
			deps
		);
		expect(result).toEqual({
			kind: "skip",
			origin: "https://cdn.e.com/og.png",
			reason: "fetch-failed",
		});
		expect(calls.uploads).toEqual([]);
	});

	it("calls a picture of 5 or more stories the site default and takes it from the others", async () => {
		const { deps, calls } = fakeDeps({
			html: `<meta property="og:image" content="https://e.com/img/brand-share.png">`,
			images: { "https://e.com/img/brand-share.png": await picture(1200, 630) },
			origins: {
				"https://e.com/img/brand-share.png": SITE_DEFAULT_STORIES - 1,
			},
		});
		const result = await findNewsImage(
			{ _id: "n5", sourceUrl: "https://e.com/post" },
			deps
		);
		expect(result).toEqual({
			kind: "skip",
			origin: "https://e.com/img/brand-share.png",
			reason: "site-default",
		});
		expect(calls.marked).toEqual(["https://e.com/img/brand-share.png"]);
		expect(calls.bytes).toEqual([]);
	});

	it("answers no-image for a page without tags and fetch-failed for a blocked page", async () => {
		expect(
			await findNewsImage(
				{ _id: "n1", sourceUrl: "https://e.com/post" },
				fakeDeps({ html: "<title>x</title>" }).deps
			)
		).toEqual({ kind: "skip", reason: "no-image" });
		expect(
			await findNewsImage(
				{ _id: "n1", sourceUrl: "https://e.com/post" },
				fakeDeps({}).deps
			)
		).toEqual({ kind: "skip", reason: "fetch-failed" });
	});

	it("reads an x.com post through fxtwitter and stores its photo", async () => {
		const { deps, calls } = fakeDeps({
			json: {
				tweet: {
					media: { photos: [{ url: "https://pbs.twimg.com/media/A.jpg" }] },
				},
			},
			images: { "https://pbs.twimg.com/media/A.jpg": await picture(1200, 675) },
		});
		const result = await findNewsImage(
			{ _id: "x1", sourceUrl: "https://x.com/a/status/123" },
			deps
		);
		expect(calls.html).toEqual([]);
		expect(calls.bytes[0]).toBe("https://api.fxtwitter.com/status/123");
		expect(result.kind === "stored" && result.source).toBe("x-post");
	});

	it("keeps every photo of an x.com post and its video with the thumbnail as poster", async () => {
		const { deps, calls } = fakeDeps({
			json: {
				tweet: {
					media: {
						photos: [
							{ url: "https://pbs.twimg.com/media/A.jpg" },
							{ url: "https://pbs.twimg.com/media/B.jpg" },
							{ url: "https://pbs.twimg.com/media/C.jpg" },
						],
						videos: [
							{
								thumbnail_url: "https://pbs.twimg.com/ext_tw_video_thumb/V.jpg",
								url: "https://video.twimg.com/v.mp4",
							},
						],
					},
				},
			},
			images: {
				"https://pbs.twimg.com/media/A.jpg": await picture(1200, 675),
				"https://pbs.twimg.com/media/B.jpg": await picture(1000, 1250),
				"https://pbs.twimg.com/media/C.jpg": await picture(900, 600),
				"https://pbs.twimg.com/ext_tw_video_thumb/V.jpg": await picture(
					1280,
					720
				),
			},
		});
		const result = await findNewsImage(
			{ _id: "x2", sourceUrl: "https://x.com/a/status/456" },
			deps
		);
		expect(calls.uploads).toHaveLength(4);
		expect(result.kind === "stored" && result.media).toEqual([
			{
				kind: "image",
				url: "https://images.example.com/news/x2.png",
				width: 1200,
				height: 675,
			},
			{
				kind: "image",
				url: "https://images.example.com/news/x2-2.png",
				width: 1000,
				height: 1250,
			},
			{
				kind: "image",
				url: "https://images.example.com/news/x2-3.png",
				width: 900,
				height: 600,
			},
			{
				kind: "video",
				url: "https://video.twimg.com/v.mp4",
				poster: "https://images.example.com/news/x2-4.png",
				width: 1280,
				height: 720,
			},
		]);
	});

	it("leaves a post without media or with a failed lookup empty", async () => {
		expect(
			await findNewsImage(
				{ _id: "x1", sourceUrl: "https://x.com/a/status/123" },
				fakeDeps({ json: { tweet: { text: "hi" } } }).deps
			)
		).toEqual({ kind: "skip", reason: "x-post-without-media" });
		expect(
			await findNewsImage(
				{ _id: "x1", sourceUrl: "https://x.com/a/status/123" },
				fakeDeps({}).deps
			)
		).toEqual({ kind: "skip", reason: "fetch-failed" });
	});

	it("uses the hq YouTube thumbnail when there is no maxres one", async () => {
		const { deps } = fakeDeps({
			images: {
				"https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg": await picture(
					480,
					360
				),
			},
		});
		const result = await findNewsImage(
			{ _id: "y1", sourceUrl: "https://youtu.be/dQw4w9WgXcQ" },
			deps
		);
		expect(result.kind === "stored" && result.origin).toBe(
			"https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
		);
	});

	it("names a too large download and a wrong content type", async () => {
		const tooLarge = fakeDeps({
			html: PAGE,
			images: {
				"https://cdn.e.com/og.png": new TooLargeError(),
				"https://cdn.e.com/tw.png": Object.assign(new Error("type"), {
					code: "content-type",
				}),
			},
		});
		const result = await findNewsImage(
			{ _id: "n1", sourceUrl: "https://e.com/post" },
			tooLarge.deps
		);
		expect(result).toEqual({
			kind: "skip",
			origin: "https://cdn.e.com/og.png",
			reason: "too-large",
		});
	});

	it("stores nothing in a dry run", async () => {
		const { deps, calls } = fakeDeps({
			html: PAGE,
			images: { "https://cdn.e.com/og.png": await picture(1200, 630) },
		});
		const result = await findNewsImage(
			{ _id: "n1", sourceUrl: "https://e.com/post" },
			deps,
			{ dryRun: true }
		);
		expect(result.kind).toBe("found");
		expect(calls.uploads).toEqual([]);
	});

	it("stops with a clear error when storage gives no https URL, never a data URL", async () => {
		for (const upload of [null, "data:image/png;base64,AAAA"]) {
			const { deps } = fakeDeps({
				html: PAGE,
				images: { "https://cdn.e.com/og.png": await picture(1200, 630) },
				upload,
			});
			await expect(
				findNewsImage({ _id: "n1", sourceUrl: "https://e.com/post" }, deps)
			).rejects.toThrow("Image storage is not configured");
		}
	});
});
