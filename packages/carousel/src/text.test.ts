import { describe, expect, test } from "bun:test";
import { fontsFor } from "./fonts";
import { loadImage } from "./images";
import { hasPicture } from "./picture";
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
