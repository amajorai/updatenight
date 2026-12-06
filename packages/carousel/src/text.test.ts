import { describe, expect, test } from "bun:test";
import { fontsFor } from "./fonts";
import { loadImage } from "./images";
import { fitPicture, hasPicture, sizeOf } from "./picture";
import {
	fitHeading,
	fitPoints,
	fitSentences,
	linesOf,
	longDate,
	shortLink,
	tidy,
	tidyList,
} from "./text";

describe("tidy", () => {
	test("drops pictographs and em dashes and joins spaces", () => {
		expect(tidy("  Fast \u2014 and  small \u{1F680}\uFE0F ")).toBe(
			"Fast, and small"
		);
		expect(tidy(undefined)).toBe("");
	});

	test("keeps the clean, non-empty items of a list", () => {
		expect(tidyList([" a ", "", "\u{1F389}", "b", "c"], 2)).toEqual(["a", "b"]);
	});
});

describe("longDate", () => {
	test("writes a day out, and nothing for what is not a day", () => {
		expect(longDate("2026-12-06")).toBe("Sunday 6 December");
		expect(longDate("2026-12-06T09:57:43Z")).toBe("Sunday 6 December");
		expect(longDate("soon")).toBe("");
		expect(longDate(undefined)).toBe("");
	});
});

describe("shortLink", () => {
	test("shows a host, and a repository with its path", () => {
		expect(shortLink("https://www.wacrm.tech/")).toBe("wacrm.tech");
		expect(shortLink("https://github.com/arnasdon/wacrm/")).toBe(
			"github.com/arnasdon/wacrm"
		);
		expect(shortLink("not a url")).toBe("");
	});
});

describe("Chinese, Japanese and Korean text", () => {
	test("breaks between characters, so a title keeps its size", () => {
		const title = "深度求索发布新模型推理成本再降一半";
		expect(linesOf(title, { size: 100 }, 1000)).toBe(2);
		expect(
			fitHeading(title, 1000, [
				[100, 2],
				[50, 2],
			])
		).toEqual({ lines: 2, size: 100 });
	});

	test("loads the fallback font only for text that needs it", async () => {
		expect(await fontsFor("Update Night café")).toEqual([]);
		const fonts = await fontsFor("Qwen 通义");
		expect(fonts.map((font) => font.name)).toEqual(["Noto Sans CJK"]);
		expect(fonts[0]?.data.byteLength).toBeGreaterThan(1_000_000);
	});
});

describe("fitting", () => {
	test("counts the lines of a text in a box", () => {
		expect(linesOf("one two three", { size: 40 }, 1000)).toBe(1);
		expect(
			linesOf(
				"Self-hostable WhatsApp CRM with a shared inbox, pipelines, broadcasts and no-code automations.",
				{ size: 38 },
				936
			)
		).toBe(2);
	});

	test("gives a short name the largest size and a long one two lines", () => {
		expect(
			fitHeading("wacrm", 936, [
				[108, 1],
				[76, 2],
			])
		).toEqual({ lines: 1, size: 108 });
		expect(
			fitHeading(
				"App Store Compliance Playbook",
				936,
				[
					[108, 1],
					[76, 1],
					[76, 2],
					[64, 2],
				],
				{ tracking: -0.04, weight: 500 }
			)
		).toEqual({ lines: 2, size: 76 });
	});

	test("falls back to the last step for a text that never fits", () => {
		expect(
			fitHeading("x".repeat(400), 936, [
				[108, 1],
				[64, 2],
			])
		).toEqual({ lines: 2, size: 64 });
	});

	test("keeps whole sentences only", () => {
		expect(
			fitSentences(
				"One short sentence. A second one that is a little longer than the first. A third.",
				{ size: 32 },
				400,
				3
			).text
		).toBe(
			"One short sentence. A second one that is a little longer than the first."
		);
	});

	test("shows only the points that fit", () => {
		const fitted = fitPoints(
			[
				"A short point",
				"A second point that is long enough to need a second line in this box",
				"Third",
			],
			{ size: 32 },
			500,
			130,
			42,
			14
		);
		expect(fitted.items.map((item) => item.lines)).toEqual([1, 1]);
		expect(fitted.height).toBe(98);
	});
});

describe("hasPicture", () => {
	const picture = "data:image/png;base64,AAAA";

	test("a tool passes with a cover or a logo, a story with its picture", () => {
		expect(hasPicture({ type: "tool", kind: "tool", name: "A" })).toBe(false);
		expect(
			hasPicture({ type: "tool", kind: "tool", name: "A", cover: picture })
		).toBe(true);
		expect(
			hasPicture({ type: "tool", kind: "tool", name: "A", logo: picture })
		).toBe(true);
		expect(hasPicture({ type: "news", title: "A" })).toBe(false);
		expect(hasPicture({ type: "news", title: "A", image: picture })).toBe(true);
		expect(hasPicture({ type: "end" })).toBe(true);
	});

	test("an address that was not loaded is not a picture", () => {
		expect(
			hasPicture({
				type: "news",
				title: "A",
				image: "https://example.com/a.png",
			})
		).toBe(false);
	});
});

describe("a picture's own size", () => {
	const url = (type: string, bytes: number[]) =>
		`data:image/${type};base64,${Buffer.from(bytes).toString("base64")}`;
	const pad = (count: number) => new Array<number>(count).fill(0);

	test("is read from a PNG, a GIF, a JPEG and a WebP", () => {
		const png = [
			...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
			...[0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52],
			...[0, 0, 0x04, 0xb0, 0, 0, 0x02, 0x76],
		];
		expect(sizeOf(url("png", png))).toEqual({ height: 630, width: 1200 });
		const gif = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x0c, 0x03, 0x98, 0x06];
		expect(sizeOf(url("gif", gif))).toEqual({ height: 1688, width: 780 });
		// A JPEG with one segment before the frame that has the size.
		const jpeg = [
			...[0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00],
			...[0xff, 0xc2, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00],
			...pad(12),
		];
		expect(sizeOf(url("jpeg", jpeg))).toEqual({ height: 720, width: 1280 });
		const webp = [
			...[0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
			...[0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0, 0, 0, 0, 0],
			...[0xaf, 0x04, 0x00, 0x9d, 0x02, 0x00],
		];
		expect(sizeOf(url("webp", webp))).toEqual({ height: 670, width: 1200 });
	});

	test("is nothing for what is not a picture or is cut short", () => {
		expect(sizeOf(undefined)).toBeUndefined();
		expect(sizeOf("https://example.com/a.png")).toBeUndefined();
		expect(sizeOf(url("png", [0x89, 0x50, 0x4e, 0x47]))).toBeUndefined();
		expect(sizeOf(url("jpeg", [0xff, 0xd8, 0xff]))).toBeUndefined();
	});
});

describe("fitPicture", () => {
	test("a picture is as wide as the text when there is room", () => {
		expect(fitPicture({ height: 630, width: 1200 }, 936, 600)).toEqual({
			height: 491,
			width: 936,
		});
	});

	test("a tall picture is made smaller in its own shape, never cropped", () => {
		const fit = fitPicture({ height: 1688, width: 780 }, 936, 600);
		expect(fit).toEqual({ height: 600, width: 277 });
		expect(fit.width / fit.height).toBeCloseTo(780 / 1688, 2);
	});

	test("a picture of an unknown size takes a cover's shape", () => {
		expect(fitPicture(undefined, 936, 900)).toEqual({
			height: 491,
			width: 936,
		});
		expect(fitPicture({ height: 630, width: 1200 }, 936, -20)).toEqual({
			height: 0,
			width: 0,
		});
	});
});

describe("loadImage", () => {
	test("refuses an address it may not read, without a request", async () => {
		expect(await loadImage(undefined)).toBeUndefined();
		expect(await loadImage("http://example.com/a.png")).toBeUndefined();
		expect(await loadImage("https://127.0.0.1/a.png")).toBeUndefined();
		expect(await loadImage("https://localhost/a.png")).toBeUndefined();
		expect(
			await loadImage("https://example.com/a.png", { hosts: ["other.com"] })
		).toBeUndefined();
	});
});
