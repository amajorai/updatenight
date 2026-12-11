import { describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";

import { docsMarkdownRewrite } from "./markdown-proxy";

const ORIGIN = "http://localhost:3001";

function rewriteOf(pathname: string, accept?: string) {
	return (
		docsMarkdownRewrite(
			new NextRequest(`${ORIGIN}${pathname}`, {
				headers: accept ? { Accept: accept } : undefined,
			})
		)?.headers.get("x-middleware-rewrite") ?? null
	);
}

describe("docs markdown copies", () => {
	test("a .md address serves the page's Markdown copy", () => {
		expect(rewriteOf("/docs/self-hosting/architecture.md")).toBe(
			`${ORIGIN}/llms.mdx/docs/self-hosting/architecture/content.md`
		);
		expect(rewriteOf("/docs.md")).toBe(`${ORIGIN}/llms.mdx/docs/content.md`);
	});

	test("Accept: text/markdown on a docs page serves its Markdown copy", () => {
		expect(rewriteOf("/docs/api/reference/news", "text/markdown")).toBe(
			`${ORIGIN}/llms.mdx/docs/api/reference/news/content.md`
		);
	});

	test("a browser gets the HTML page", () => {
		expect(
			rewriteOf(
				"/docs/api/reference/news",
				"text/html,application/xhtml+xml,*/*;q=0.8"
			)
		).toBeNull();
	});

	test("addresses outside /docs pass through untouched", () => {
		expect(rewriteOf("/llms.txt", "text/markdown")).toBeNull();
		expect(rewriteOf("/news", "text/markdown")).toBeNull();
	});
});
