import { expect, test } from "bun:test";

import { legacyDocsRedirects } from "./legacy-redirects";

const APP = "https://app.updatenight.com";
const redirects = legacyDocsRedirects(APP);

/** The first redirect whose source matches, as Next.js picks it. */
function target(pathname: string) {
	for (const redirect of redirects) {
		const pattern = new RegExp(
			`^${redirect.source
				.replaceAll(".", "\\.")
				.replace("/:path*", "(?:/(.*))?")}$`
		);
		const match = pattern.exec(pathname);
		if (match) {
			return redirect.destination.replace(
				"/:path*",
				match[1] ? `/${match[1]}` : ""
			);
		}
	}
	return null;
}

test("every redirect is for the old docs host only, and permanent", () => {
	for (const redirect of redirects) {
		expect(redirect.has).toEqual([
			{ type: "host", value: "docs.updatenight.com" },
		]);
		expect(redirect.permanent).toBe(true);
		expect(redirect.destination.startsWith(`${APP}/`)).toBe(true);
	}
});

test("docs pages keep their path on the app", () => {
	expect(target("/docs")).toBe(`${APP}/docs`);
	expect(target("/docs/cli/usage")).toBe(`${APP}/docs/cli/usage`);
	expect(target("/llms.mdx/docs/cli/content.md")).toBe(
		`${APP}/llms.mdx/docs/cli/content.md`
	);
	expect(target("/og/docs/cli/image.webp")).toBe(
		`${APP}/og/docs/cli/image.webp`
	);
});

test("the old site's own addresses move to their new names", () => {
	expect(target("/mcp")).toBe(`${APP}/api/docs/mcp`);
	expect(target("/api/search")).toBe(`${APP}/api/docs/search`);
	expect(target("/llms.txt")).toBe(`${APP}/docs/llms.txt`);
	expect(target("/llms-full.txt")).toBe(`${APP}/docs/llms-full.txt`);
});

test("the old home page and anything else go to /docs", () => {
	expect(target("/")).toBe(`${APP}/docs`);
	expect(target("/news")).toBe(`${APP}/docs`);
});
