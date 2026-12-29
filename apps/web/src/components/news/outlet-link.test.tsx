import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
	OutletLink,
	OutletPicture,
	outletHref,
	outletName,
	outletPictureUrl,
	type StorySource,
} from "./outlet-link";

const PLAIN: StorySource = {
	sourceName: "Example Wire",
	sourceUrl: "https://news.example.com/a/story",
};

const LINKED: StorySource = {
	...PLAIN,
	outlet: {
		logo: "https://cdn.example.com/logo.png",
		name: "Example",
		slug: "example",
	},
};

describe("outlet helpers", () => {
	test("the profile address escapes the slug", () => {
		expect(outletHref({ slug: "example" })).toBe("/publishers/example");
		expect(outletHref({ slug: "a/b" })).toBe("/publishers/a%2Fb");
	});

	test("the outlet's name wins over the story's source name", () => {
		expect(outletName(LINKED)).toBe("Example");
		expect(outletName(PLAIN)).toBe("Example Wire");
		expect(
			outletName({ ...PLAIN, outlet: { name: "", slug: "example" } })
		).toBe("Example Wire");
	});

	test("the outlet's logo wins, else the site icon by host", () => {
		expect(outletPictureUrl(LINKED)).toBe("https://cdn.example.com/logo.png");
		expect(outletPictureUrl(PLAIN, 128)).toBe(
			"https://www.google.com/s2/favicons?domain=news.example.com&sz=128"
		);
		expect(
			outletPictureUrl({ ...LINKED, outlet: { name: "Example", slug: "e" } })
		).toContain("google.com/s2/favicons");
		expect(
			outletPictureUrl({ sourceName: "x", sourceUrl: "not a url" })
		).toBeUndefined();
	});
});

describe("OutletLink", () => {
	test("a story with an outlet links its profile above the stretched title", () => {
		const html = renderToStaticMarkup(
			<OutletLink icon={{ size: 14 }} story={LINKED} />
		);
		expect(html).toContain('href="/publishers/example"');
		expect(html).toContain("relative z-10");
		expect(html).toContain("focus-visible:ring-2");
		expect(html).toContain('src="https://cdn.example.com/logo.png"');
		expect(html).toContain(">Example</span>");
		expect(html).not.toContain("tabindex");
		expect(html).not.toContain("aria-hidden");
	});

	test("a story without an outlet shows its source as plain text", () => {
		const html = renderToStaticMarkup(
			<OutletLink icon={{ size: 14 }} story={PLAIN} />
		);
		expect(html).not.toContain("<a");
		expect(html).toContain("favicons?domain=news.example.com&amp;sz=64");
		expect(html).toContain(">Example Wire</span>");
	});

	test("the mouse-only picture link is out of the tab order and hidden", () => {
		const html = renderToStaticMarkup(
			<OutletLink mouseOnly story={LINKED}>
				<OutletPicture size={20} story={LINKED} />
			</OutletLink>
		);
		expect(html).toContain('href="/publishers/example"');
		expect(html).toContain('tabindex="-1"');
		expect(html).toContain('aria-hidden="true"');
		expect(html).not.toContain("Example</span>");
	});

	test("the picture has a white tile, so a black logo shows on a dark page", () => {
		const html = renderToStaticMarkup(
			<OutletPicture className="size-12" size={48} story={LINKED} />
		);
		expect(html).toContain("bg-white");
		expect(html).toContain("size-12");
	});

	test("no picture renders when the address has no host", () => {
		const html = renderToStaticMarkup(
			<OutletPicture
				size={14}
				story={{ sourceName: "x", sourceUrl: "not a url" }}
			/>
		);
		expect(html).toBe("");
	});
});
