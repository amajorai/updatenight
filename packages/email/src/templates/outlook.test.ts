import { describe, expect, test } from "bun:test";
import { SAMPLE_EMAILS, SAMPLE_HTML } from "../all.ts";
import { SAMPLE_DAILY, SAMPLE_SITE, SAMPLE_WEEKLY } from "./fixtures.ts";
import { renderDailyDigest, renderWeeklyDigest } from "./newsletter/render.tsx";
import type { DigestStory, DigestTool } from "./newsletter/types.ts";

// Classic Outlook for Windows draws mail with Word. These rules keep every
// mail in the part of HTML that Word can draw.

const COMMENT_MARK = /\[if !?mso\]|\[endif\]/g;
const FOR_WORD = /<!--\[if mso\]>([\s\S]*?)<!\[endif\]-->/g;
const NOT_FOR_WORD = /<!--\[if !mso\]><!-->[\s\S]*?<!--<!\[endif\]-->/g;
const STYLE = /style="([^"]*)"/g;
const LINE_HEIGHT = /(?:^|;)line-height:([^;]+)/g;
const FIXED_LINE = /^(?:0|normal|\d+px)$/;
const MAX_WIDTH_BOX = /<\w+[^>]*style="[^"]*max-width:([1-9]\d*)px[^>]*>/g;
const PICTURE = /<img[^>]*>/g;
const PX_WIDTH = /\swidth="\d+"/;
const BAD_PICTURE = /\.(?:avif|svg|webp)(?:[?#"]|$)/;
const COMMENT_IN_TEXT = /\[if|\[endif|mso-|&nbsp;|\u00A0|<!--/;
const TABLE_TAGS = ["table", "tr", "td"];

const MAILS: Record<string, () => Promise<string>> = {
	...Object.fromEntries(
		Object.entries(SAMPLE_EMAILS).map(([name, render]) => [
			name,
			async () => (await render()).html,
		])
	),
	...SAMPLE_HTML,
	"an odd number of tools": () =>
		renderWeeklyDigest({
			...SAMPLE_WEEKLY,
			tools: SAMPLE_WEEKLY.tools.slice(0, 3),
		}),
};

/** The mail as Word reads it: its own parts in, the parts for others out. */
function wordView(html: string): string {
	return html.replace(NOT_FOR_WORD, "").replace(FOR_WORD, "$1");
}

/**
 * Each comment ends before the next one starts. Word cannot read a comment
 * inside a comment.
 */
function commentsTakeTurns(html: string): boolean {
	const marks = html.match(COMMENT_MARK) ?? [];
	return (
		marks.length > 0 &&
		marks.length % 2 === 0 &&
		marks.every((mark, index) => (mark === "[endif]") === (index % 2 === 1))
	);
}

function count(html: string, start: string): number {
	return html.split(start).length - 1;
}

describe("every mail in classic Outlook", () => {
	for (const [name, render] of Object.entries(MAILS)) {
		test(`${name}: whole comments and whole tables`, async () => {
			const html = await render();
			expect(html).not.toContain("mso-only");
			expect(commentsTakeTurns(html)).toBe(true);
			const word = wordView(html);
			for (const tag of TABLE_TAGS) {
				const opened = count(word, `<${tag} `) + count(word, `<${tag}>`);
				expect(opened, tag).toBe(count(word, `</${tag}>`));
			}
		});

		test(`${name}: widths and line heights Word reads`, async () => {
			const html = await render();
			for (const box of html.matchAll(MAX_WIDTH_BOX)) {
				const before = html.slice(0, box.index);
				expect(before).toEndWith("<![endif]-->");
				expect(before.slice(before.lastIndexOf("<!--[if mso]>"))).toContain(
					`width="${box[1]}"`
				);
			}
			for (const [, style = ""] of html.matchAll(STYLE)) {
				for (const [, height] of style.matchAll(LINE_HEIGHT)) {
					expect(height).toMatch(FIXED_LINE);
				}
			}
			for (const [picture] of wordView(html).matchAll(PICTURE)) {
				expect(picture).toMatch(PX_WIDTH);
				expect(picture).not.toMatch(BAD_PICTURE);
			}
		});
	}

	test("leaves out pictures of a kind Word cannot draw", async () => {
		const src = `${SAMPLE_SITE}/made-up.webp`;
		const image = `${src}?size=2`;
		const story = (one: DigestStory) => ({ ...one, image });
		const tool = (one: DigestTool) => ({ ...one, image });
		const issue = {
			banner: { alt: "The issue", height: 630, src, width: 1200 },
			sponsor: { image, line: "A line.", name: "Acme", url: SAMPLE_SITE },
		};
		const mails = [
			await renderWeeklyDigest({
				...SAMPLE_WEEKLY,
				...issue,
				lead: story(SAMPLE_WEEKLY.stories[0] as DigestStory),
				stories: SAMPLE_WEEKLY.stories.map(story),
				tools: SAMPLE_WEEKLY.tools.map(tool),
			}),
			await renderDailyDigest({
				...SAMPLE_DAILY,
				...issue,
				stories: SAMPLE_DAILY.stories.map(story),
				tools: SAMPLE_DAILY.tools.map(tool),
			}),
		];
		for (const html of mails) {
			expect(html).toContain(src);
			expect(wordView(html)).not.toContain(src);
			expect(commentsTakeTurns(html)).toBe(true);
		}
	});
});

describe("the plain text version", () => {
	for (const [name, render] of Object.entries(SAMPLE_EMAILS)) {
		test(`${name} has nothing of the parts for Outlook`, async () => {
			expect((await render()).text).not.toMatch(COMMENT_IN_TEXT);
		});
	}
});
