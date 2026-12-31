import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG_CATEGORIES } from "@updatenight/types/taxonomy";
import { updatenightPublicApi } from "./openapi-document";

// The hand-written API pages beside the reference. A reader copies the paths
// and field names from them, so they must be the ones the API has.

const API_CALL = /\b(GET|POST|PUT|PATCH|DELETE) (\/api\/[^\s`"?]*)/g;
const API_PATH = /\/api\//;
const PATH_PARAM = /\{[^}]+\}/g;
const CATEGORY_ROW = /^\| `([a-z0-9-]+)` \|/gm;

function apiPage(name: string): string {
	return readFileSync(
		join(import.meta.dirname, "../../../content/docs/api", `${name}.mdx`),
		"utf8"
	);
}

/** Every "METHOD /path" the public reference holds, as a pattern. */
const operations = Object.entries(updatenightPublicApi.paths ?? {}).flatMap(
	([path, item]) =>
		Object.keys(item ?? {}).map((method) => ({
			method: method.toUpperCase(),
			pattern: new RegExp(`^${path.replace(PATH_PARAM, "[^/]+")}$`),
		}))
);

function unknownCalls(page: string): string[] {
	return [...apiPage(page).matchAll(API_CALL)]
		.filter(([, , path]) => !path?.startsWith("/api/admin/"))
		.filter(
			([, method, path]) =>
				!operations.some(
					(operation) =>
						operation.method === method && operation.pattern.test(path ?? "")
				)
		)
		.map(([call]) => call);
}

describe("the hand-written API pages", () => {
	for (const page of ["authentication", "entries", "library", "news"]) {
		test(`${page} names only paths the API has`, () => {
			expect(apiPage(page)).toMatch(API_PATH);
			expect(unknownCalls(page)).toEqual([]);
		});
	}

	test("entries lists the categories an entry can have", () => {
		const section = apiPage("entries").split("## Category Slugs")[1] ?? "";
		const slugs = [...section.matchAll(CATEGORY_ROW)].map(([, slug]) => slug);
		expect(slugs.sort()).toEqual(
			CATALOG_CATEGORIES.map(({ slug }) => slug).sort()
		);
	});

	test("news shows the field names of a story", () => {
		const page = apiPage("news");
		for (const field of ["sourceName", "sourceUrl", "postedAt"]) {
			expect(page).toContain(`"${field}": `);
		}
		expect(page).not.toContain("publishedAt");
	});

	test("the device sign-in sends the client id with the token request", () => {
		const page = apiPage("authentication");
		const tokenRequest = page.slice(
			page.indexOf("/api/auth/device/token"),
			page.indexOf("/api/auth/device/token") + 400
		);
		expect(tokenRequest).toContain('"grant_type"');
		expect(tokenRequest).toContain('"client_id"');
		expect(page).toContain('"expires_in": 1800');
	});
});
