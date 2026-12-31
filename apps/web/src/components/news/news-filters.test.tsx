import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { newsOrigin } from "@/src/lib/news-list";
import { NewsFilters, NewsOriginSwitch, newsHref } from "./news-filters";

const LINK = /<a ([^>]*)>(.*?)<\/a>/g;
const HREF = /href="([^"]*)"/;
const TAG = /<[^>]*>/g;

/** The text and address of each switch option, and which one is current. */
function options(html: string) {
	return [...html.matchAll(LINK)].map(([, attrs, body]) => ({
		current: attrs.includes('aria-current="page"'),
		href: attrs.match(HREF)?.[1]?.replaceAll("&amp;", "&"),
		label: body.replace(TAG, ""),
	}));
}

describe("newsOrigin", () => {
	test("keeps curated", () => {
		expect(newsOrigin("curated")).toBe("curated");
	});

	test("an old auto link falls back to all news", () => {
		expect(newsOrigin("auto")).toBeUndefined();
	});

	test("anything else is all news", () => {
		expect(newsOrigin(undefined)).toBeUndefined();
		expect(newsOrigin("")).toBeUndefined();
		expect(newsOrigin(["curated"])).toBeUndefined();
	});
});

describe("NewsFilters", () => {
	const row = (active?: string) =>
		options(
			renderToStaticMarkup(
				<NewsFilters
					active={active}
					categories={[{ count: 3, name: "launch" }]}
					origin="curated"
					total={3}
				/>
			)
		);

	test("the chosen kind stays in the row when it has no news", () => {
		expect(row("funding").filter((o) => o.current)).toEqual([
			{
				current: true,
				href: "/news?category=funding&origin=curated",
				label: "Funding0",
			},
		]);
	});

	test("a chosen kind with news shows once", () => {
		expect(row("launch")).toHaveLength(2);
		expect(row()).toHaveLength(2);
	});
});

describe("NewsOriginSwitch", () => {
	test("offers All and Curated only, each with its own address", () => {
		const html = renderToStaticMarkup(<NewsOriginSwitch />);
		expect(options(html)).toEqual([
			{ current: true, href: "/news", label: "All" },
			{ current: false, href: "/news?origin=curated", label: "Curated" },
		]);
		expect(html).not.toContain("Auto");
	});

	test("?origin=auto shows All as chosen", () => {
		const html = renderToStaticMarkup(
			<NewsOriginSwitch origin={newsOrigin("auto")} />
		);
		expect(options(html).filter((o) => o.current)).toEqual([
			{ current: true, href: "/news", label: "All" },
		]);
	});

	test("the chosen category stays in both addresses", () => {
		const html = renderToStaticMarkup(
			<NewsOriginSwitch category="launches" origin="curated" />
		);
		expect(options(html)).toEqual([
			{ current: false, href: "/news?category=launches", label: "All" },
			{
				current: true,
				href: "/news?category=launches&origin=curated",
				label: "Curated",
			},
		]);
	});

	test("newsHref puts the origin in the address", () => {
		expect(newsHref(undefined, 2, "curated")).toBe(
			"/news?origin=curated&page=2"
		);
	});
});
