import { describe, expect, it } from "bun:test";
import { insightSourceOf, insightVisitOf, pageBefore } from "./insight-visit";

const SITE = "https://site.test";
const POST = `${SITE}/posts/0123456789abcdef01234567`;

describe("where a visit came from", () => {
	it("knows the places of the site", () => {
		for (const [path, source] of [
			["/", "feed"],
			["/following", "feed"],
			["/people/ada", "profile"],
			["/people/ada/followers", "profile"],
			["/search?q=ada", "search"],
			["/newsletter/issue-3", "newsletter"],
			["/posts/fedcba9876543210fedcba98", "other"],
			["/peoples", "other"],
		] as const) {
			expect(insightSourceOf(POST, `${SITE}${path}`)).toBe(source);
		}
	});

	it("says only that another site linked here", () => {
		expect(insightSourceOf(POST, "https://example.com/private?q=1")).toBe(
			"links"
		);
	});

	it("takes the newsletter mark over the page before", () => {
		expect(
			insightSourceOf(`${POST}?utm_source=newsletter`, "https://mail.test/")
		).toBe("newsletter");
	});

	it("does not guess without a page before", () => {
		expect(insightSourceOf(POST, null)).toBe("other");
		expect(insightSourceOf(POST, "not an address")).toBe("other");
	});

	it("skips the same page with another query", () => {
		expect(pageBefore(POST, [`${POST}?sort=new`, null, `${SITE}/`])).toBe(
			`${SITE}/`
		);
		expect(pageBefore(POST, [])).toBeNull();
	});
});

describe("the visit in a request", () => {
	it("keeps what it knows and drops the rest", () => {
		expect(
			insightVisitOf({
				handle: "ada",
				kind: "profile",
				referrer: "https://example.com/private",
				source: "links",
			})
		).toEqual({ handle: "ada", kind: "profile", source: "links" });
		expect(insightVisitOf({ handle: "ada", kind: "link" })).toEqual({
			handle: "ada",
			kind: "link",
		});
	});

	it("refuses anything else", () => {
		for (const value of [
			null,
			"post",
			{},
			{ id: "1", kind: "post", source: "feed" },
			{ id: "0123456789abcdef01234567", kind: "post", source: "bing" },
			{ handle: "../x", kind: "link" },
			{ handle: "ada", kind: "news", source: "feed" },
		]) {
			expect(insightVisitOf(value)).toBeNull();
		}
	});
});
