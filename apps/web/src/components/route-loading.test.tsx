import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/",
	useSearchParams: () => new URLSearchParams(),
}));

const {
	DirectoryListLoading,
	HomeLoading,
	NewsItemLoading,
	NewsLoading,
	PublishersLoading,
	SearchLoading,
} = await import("./route-loading");

const PAGES = [
	[HomeLoading, "Loading the feed"],
	[NewsLoading, "Loading the news"],
	[NewsItemLoading, "Loading the story"],
	[DirectoryListLoading, "Loading the directory"],
	[SearchLoading, "Loading the results"],
	[PublishersLoading, "Loading the publishers"],
] as const;

describe("the loading state of a page", () => {
	for (const [Page, label] of PAGES) {
		test(`${label}: a labelled skeleton, a screen tall, its sample inert`, () => {
			const html = renderToStaticMarkup(<Page />);
			expect(html).toContain(label);
			expect(html).toContain("min-h-svh");
			expect(html).toContain('aria-hidden="true" inert=""');
			expect(html).not.toContain("animate-");
		});
	}

	test("the heading of the Directory shows at once", () => {
		const html = renderToStaticMarkup(<DirectoryListLoading />);
		expect(html).toContain("Directory</h1>");
	});
});
