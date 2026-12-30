import { describe, expect, it } from "bun:test";
import {
	jpegHeaderOnly,
	picture,
	pngHeaderOnly,
} from "./news-image.fixtures.ts";
import { prepareImage } from "./news-image-prepare.ts";
import {
	looksLikeJunkImage,
	looksLikeSiteCard,
	NEWS_IMAGE_MAX_PIXELS,
	sizeProblem,
} from "./news-image-rules.ts";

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
