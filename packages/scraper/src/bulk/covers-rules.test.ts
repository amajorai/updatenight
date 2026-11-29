import { describe, expect, test } from "bun:test";
import {
	assembleCover,
	asWebsite,
	chooseWebsite,
	imageSize,
	isBlankShot,
	isGoodOgImage,
	isGoodReadmeImage,
	type PageCheck,
	pickReadmeImages,
	readmeRawBase,
	rejectPage,
	shotStats,
	websiteFields,
} from "./covers-rules.ts";

function pngBytes(width: number, height: number): Uint8Array {
	const bytes = new Uint8Array(40);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
	bytes.set([0x49, 0x48, 0x44, 0x52], 12);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	return bytes;
}

function jpegBytes(width: number, height: number): Uint8Array {
	// SOI, an APP0 segment, then SOF0 with the size.
	const bytes = new Uint8Array(40);
	bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
	bytes.set([0xff, 0xc0, 0x00, 0x11, 0x08], 8);
	const view = new DataView(bytes.buffer);
	view.setUint16(13, height);
	view.setUint16(15, width);
	return bytes;
}

function gifBytes(width: number, height: number): Uint8Array {
	const bytes = new Uint8Array(30);
	bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
	const view = new DataView(bytes.buffer);
	view.setUint16(6, width, true);
	view.setUint16(8, height, true);
	return bytes;
}

function webpBytes(width: number, height: number): Uint8Array {
	const bytes = new Uint8Array(40);
	const text = (at: number, value: string) =>
		bytes.set(
			[...value].map((char) => char.charCodeAt(0)),
			at
		);
	text(0, "RIFF");
	text(8, "WEBP");
	text(12, "VP8X");
	const w = width - 1;
	const h = height - 1;
	bytes.set(
		[w % 256, Math.floor(w / 256) % 256, Math.floor(w / 65_536) % 256],
		24
	);
	bytes.set(
		[h % 256, Math.floor(h / 256) % 256, Math.floor(h / 65_536) % 256],
		27
	);
	return bytes;
}

function solid(pixels: number, rgb: [number, number, number]): number[] {
	const data: number[] = [];
	for (let i = 0; i < pixels; i++) {
		data.push(rgb[0], rgb[1], rgb[2], 255);
	}
	return data;
}

describe("website choice", () => {
	test("a real homepage wins", () => {
		expect(
			chooseWebsite({
				homepageUrl: "https://acme.dev/",
				repoHomepage: "https://other.dev",
				docsUrl: "https://docs.acme.dev",
			})
		).toEqual({ from: "homepage", url: "https://acme.dev/" });
	});

	test("a GitHub homepage falls through to the repo's homepage field", () => {
		expect(
			chooseWebsite({
				homepageUrl: "https://github.com/acme/tool",
				repoHomepage: "acme.github.io/tool",
			})
		).toBeNull();
		expect(
			chooseWebsite({
				homepageUrl: "https://github.com/acme/tool",
				repoHomepage: "https://acme.github.io/tool/",
			})
		).toEqual({ from: "repo-homepage", url: "https://acme.github.io/tool/" });
	});

	test("registries are not websites; docs come last", () => {
		expect(
			chooseWebsite({
				homepageUrl: "https://www.npmjs.com/package/acme",
				repoHomepage: "https://pypi.org/project/acme",
				docsUrl: "http://docs.acme.dev/start",
			})
		).toEqual({ from: "docs", url: "https://docs.acme.dev/start" });
		expect(asWebsite("https://crates.io/crates/acme")).toBeUndefined();
		expect(asWebsite("ftp://acme.dev")).toBeUndefined();
		expect(chooseWebsite({ homepageUrl: "https://github.com/a/b" })).toBeNull();
	});

	test("the website becomes the homepage and the repo stays as repoUrl", () => {
		expect(
			websiteFields({
				homepageUrl: "https://github.com/acme/tool",
				repoHomepage: "https://acme.dev",
			})
		).toEqual({
			homepageUrl: "https://acme.dev/",
			repoUrl: "https://github.com/acme/tool",
		});
		expect(
			websiteFields({
				homepageUrl: "https://acme.dev",
				repoUrl: "https://github.com/acme/tool",
				repoHomepage: "https://elsewhere.dev",
			})
		).toEqual({});
		expect(
			websiteFields({ homepageUrl: "https://github.com/acme/tool" })
		).toEqual({ repoUrl: "https://github.com/acme/tool" });
	});
});

describe("README images", () => {
	const base = readmeRawBase("acme", "tool");

	test("badges, avatars, icons and SVGs are skipped; relative paths resolve against the raw URL", () => {
		const readme = [
			"# Acme",
			"[![CI](https://github.com/acme/tool/actions/workflows/ci.yml/badge.svg)](x)",
			"![npm](https://img.shields.io/npm/v/acme.svg)",
			"![cov](https://badgen.net/codecov/c/github/acme/tool)",
			'<img src="https://avatars.githubusercontent.com/u/1?v=4" width="40">',
			"![logo](./assets/logo.svg)",
			'<img src="docs/icon.png">',
			"![demo](./docs/demo.gif)",
			'<p><img src="/assets/hero.png" width="800" alt="hero"></p>',
			'<img src="small.png" width="120">',
			"![shot](https://github.com/acme/tool/blob/main/shot.png?raw=true)",
		].join("\n");
		expect(pickReadmeImages(readme, base)).toEqual([
			"https://raw.githubusercontent.com/acme/tool/HEAD/docs/demo.gif",
			"https://raw.githubusercontent.com/acme/tool/HEAD/assets/hero.png",
			"https://raw.githubusercontent.com/acme/tool/main/shot.png?raw=true",
		]);
	});

	test("reference images and titles are read, duplicates and data URLs dropped", () => {
		const readme = [
			'![one](https://cdn.acme.dev/one.png "Title")',
			"![two][hero]",
			"![again](https://cdn.acme.dev/one.png)",
			"![inline](data:image/png;base64,AAAA)",
			"[hero]: https://cdn.acme.dev/hero.webp",
		].join("\n");
		expect(pickReadmeImages(readme, base)).toEqual([
			"https://cdn.acme.dev/one.png",
			"https://cdn.acme.dev/hero.webp",
		]);
	});

	test("README images under 300 px wide are not covers", () => {
		expect(isGoodReadmeImage(imageSize(pngBytes(200, 200)))).toBe(false);
		expect(isGoodReadmeImage(imageSize(pngBytes(900, 500)))).toBe(true);
		expect(isGoodReadmeImage(null)).toBe(false);
	});

	test("skips wordmark banners wider than 3.5:1", () => {
		expect(isGoodReadmeImage(imageSize(pngBytes(2505, 503)))).toBe(false);
		expect(isGoodReadmeImage(imageSize(pngBytes(1280, 400)))).toBe(true);
	});
});

describe("image headers", () => {
	test("reads PNG, JPEG, GIF and WebP sizes", () => {
		expect(imageSize(pngBytes(1200, 630))).toEqual({
			type: "png",
			width: 1200,
			height: 630,
		});
		expect(imageSize(jpegBytes(1280, 720))).toEqual({
			type: "jpeg",
			width: 1280,
			height: 720,
		});
		expect(imageSize(gifBytes(640, 360))).toEqual({
			type: "gif",
			width: 640,
			height: 360,
		});
		expect(imageSize(webpBytes(1600, 900))).toEqual({
			type: "webp",
			width: 1600,
			height: 900,
		});
		expect(
			imageSize(new TextEncoder().encode("<svg xmlns='...'></svg> padding"))
		).toBeNull();
	});

	test("og:image must be a wide real image, not a logo", () => {
		const wide = imageSize(pngBytes(1200, 630));
		expect(isGoodOgImage("https://acme.dev/og.png", wide)).toBe(true);
		expect(isGoodOgImage("https://acme.dev/logo.png", wide)).toBe(false);
		expect(
			isGoodOgImage("https://acme.dev/og.png", imageSize(pngBytes(512, 512)))
		).toBe(false);
		expect(
			isGoodOgImage("https://acme.dev/og.png", imageSize(pngBytes(1200, 1200)))
		).toBe(false);
	});
});

describe("blank shots", () => {
	const pixels = 160 * 100;

	test("one colour, or one colour with a few marks, is blank", () => {
		expect(isBlankShot(shotStats(solid(pixels, [255, 255, 255])))).toBe(true);
		const almost = solid(pixels, [12, 12, 12]);
		for (let i = 0; i < 200; i++) {
			almost.splice(i * 4 * 37, 4, 240, 240, 240, 255);
		}
		expect(isBlankShot(shotStats(almost))).toBe(true);
		expect(isBlankShot(shotStats([]))).toBe(true);
	});

	test("a page with content is not blank", () => {
		const half = [
			...solid(pixels / 2, [255, 255, 255]),
			...solid(pixels / 2, [20, 30, 60]),
		];
		expect(isBlankShot(shotStats(half))).toBe(false);
		const gradient: number[] = [];
		for (let i = 0; i < pixels; i++) {
			const value = Math.floor((i / pixels) * 255);
			gradient.push(value, 255 - value, 128, 255);
		}
		expect(isBlankShot(shotStats(gradient))).toBe(false);
	});
});

describe("rejected pages", () => {
	const ok: PageCheck = {
		url: "https://acme.dev/",
		finalUrl: "https://acme.dev/",
		status: 200,
		title: "Acme: deploy previews",
		text: "Acme builds a preview for every pull request. ".repeat(30),
		html: "<html><body>Acme</body></html>",
		hasPasswordField: false,
	};

	test("a normal landing page passes, even when it mentions 404 in long text", () => {
		expect(rejectPage(ok)).toBeNull();
		expect(
			rejectPage({
				...ok,
				text: `${ok.text} We fixed the 404 page not found bug.`,
			})
		).toBeNull();
	});

	test("Cloudflare and captcha challenges", () => {
		expect(rejectPage({ ...ok, title: "Just a moment...", text: "" })).toBe(
			"challenge"
		);
		expect(
			rejectPage({
				...ok,
				status: 403,
				title: "acme.dev",
				text: "Verify you are human by completing the action below.",
			})
		).toBe("challenge");
	});

	test("error pages", () => {
		expect(rejectPage({ ...ok, status: 404 })).toBe("error-page");
		expect(rejectPage({ ...ok, title: "404 Not Found", text: "nginx" })).toBe(
			"error-page"
		);
		expect(
			rejectPage({
				...ok,
				title: "Site not found · GitHub Pages",
				text: "There isn't a GitHub Pages site here.",
			})
		).toBe("error-page");
		expect(
			rejectPage({
				...ok,
				title: "acme",
				text: "404: NOT_FOUND Code: DEPLOYMENT_NOT_FOUND",
			})
		).toBe("error-page");
	});

	test("login walls", () => {
		expect(
			rejectPage({ ...ok, finalUrl: "https://acme.dev/login?next=/" })
		).toBe("login-wall");
		expect(
			rejectPage({
				...ok,
				text: "Sign in to Acme. Email. Password. Forgot password?",
				hasPasswordField: true,
			})
		).toBe("login-wall");
		expect(
			rejectPage({
				...ok,
				url: "https://acme.dev/login",
				finalUrl: "https://acme.dev/login",
			})
		).toBeNull();
	});

	test("parked domains", () => {
		expect(
			rejectPage({
				...ok,
				title: "acme.dev",
				text: "This domain is for sale",
				html: "<html>This domain is for sale. Buy this domain at hugedomains</html>",
			})
		).toBe("parked");
	});
});

describe("cover order", () => {
	const shot = {
		source: "screenshot" as const,
		url: "https://r2.dev/covers/tool/acme.jpg",
	};
	const og = {
		source: "og" as const,
		url: "https://r2.dev/covers/tool/acme-og.png",
	};
	const readme = {
		source: "readme" as const,
		url: "https://r2.dev/covers/tool/acme-readme.gif",
	};
	const card = {
		source: "github-card" as const,
		url: "https://r2.dev/covers/tool/acme-card.png",
	};

	test("screenshot, then og:image, then README; the card is never a gallery item", () => {
		expect(assembleCover([card, readme, og, shot])).toEqual({
			coverSource: "screenshot",
			ogImage: shot.url,
			screenshots: [shot.url, og.url, readme.url],
		});
		expect(assembleCover([readme, og])?.coverSource).toBe("og");
		expect(assembleCover([card, readme])?.coverSource).toBe("readme");
		expect(assembleCover([card])).toEqual({
			coverSource: "github-card",
			ogImage: card.url,
			screenshots: [card.url],
		});
		expect(assembleCover([])).toBeNull();
	});

	test("older gallery images follow, at most four, never a card or a data URL", () => {
		const cover = assembleCover(
			[shot],
			[
				"https://opengraph.githubassets.com/1/acme/tool",
				"data:image/jpeg;base64,AAAA",
				"https://r2.dev/screenshots/old-1.jpg",
				"https://r2.dev/content/old-2.png",
				"https://r2.dev/content/old-3.png",
				"https://r2.dev/content/old-4.png",
			]
		);
		expect(cover?.screenshots).toEqual([
			shot.url,
			"https://r2.dev/screenshots/old-1.jpg",
			"https://r2.dev/content/old-2.png",
			"https://r2.dev/content/old-3.png",
		]);
	});

	test("without a screenshot yet the cover is pending", () => {
		expect(assembleCover([og], [], true)?.coverSource).toBe("pending");
		expect(assembleCover([shot], [], true)?.coverSource).toBe("screenshot");
	});
});
