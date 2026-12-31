import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ArticleBody } from "./article-body";

const CODE_BOX = /<pre[^>]*>/;

describe("a code block in an article", () => {
	test("takes the keyboard, so a long line can be scrolled, and shows it", () => {
		const html = renderToStaticMarkup(
			<ArticleBody markdown={"Run this:\n\n```\nbun install\n```"} />
		);
		const box = html.match(CODE_BOX)?.[0];
		expect(box).toContain('tabindex="0"');
		expect(box).toContain("focus-visible:ring-2");
	});
});
