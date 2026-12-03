import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
	PublisherKindFilter,
	publisherKind,
	publishersHref,
} from "./publisher-kind-filter";

const CURRENT_RE = /aria-current="page"/g;
const OUTLETS_CURRENT_RE =
	/aria-current="page"[^>]*href="\/publishers\?kind=outlets"/;

describe("publisher kind filter", () => {
	test("only outlets is read from the query; anything else is tool makers", () => {
		expect(publisherKind("outlets")).toBe("outlets");
		expect(publisherKind(["outlets", "makers"])).toBe("outlets");
		expect(publisherKind("makers")).toBe("makers");
		expect(publisherKind(undefined)).toBe("makers");
		expect(publisherKind("anything")).toBe("makers");
	});

	test("tool makers is the plain page, outlets a real link with ?kind=", () => {
		expect(publishersHref("makers")).toBe("/publishers");
		expect(publishersHref("outlets")).toBe("/publishers?kind=outlets");
	});

	test("each pill is a link and the active one is marked", () => {
		const html = renderToStaticMarkup(<PublisherKindFilter active="outlets" />);
		expect(html).toContain('href="/publishers"');
		expect(html).toContain('href="/publishers?kind=outlets"');
		expect(html).toContain("Tool makers");
		expect(html).toContain("News outlets");
		expect(html.match(CURRENT_RE)?.length).toBe(1);
		expect(html).toMatch(OUTLETS_CURRENT_RE);
	});
});
