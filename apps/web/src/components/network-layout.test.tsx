import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

// Another test may have replaced next/navigation with only what it needs.
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/",
}));

const { NetworkLayout } = await import("./network-layout");

const BUTTON = 'aria-label="Open side panel"';

describe("the right panel of a page", () => {
	test("has a button for phones, and its cards are in the page once", () => {
		const html = renderToStaticMarkup(
			<NetworkLayout active="home" rightRail={<p>Rail card</p>}>
				<p>Feed</p>
			</NetworkLayout>
		);
		expect(html.split(BUTTON)).toHaveLength(2);
		expect(html.split("Rail card")).toHaveLength(2);
		// Before the page's own content, and only below 640px.
		expect(html.indexOf(BUTTON)).toBeLessThan(html.indexOf("Feed"));
		expect(html).toContain("sm:hidden");
	});

	test("a page without cards has no button", () => {
		const html = renderToStaticMarkup(
			<NetworkLayout active="home">
				<p>Story</p>
			</NetworkLayout>
		);
		expect(html).toContain("Story");
		expect(html).not.toContain(BUTTON);
	});
});
