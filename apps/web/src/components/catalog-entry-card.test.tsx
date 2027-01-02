import { describe, expect, mock, test } from "bun:test";
import type { EntryCardLayout } from "@updatenight/ui/components/entry-card";
import { renderToStaticMarkup } from "react-dom/server";
import { type DiscoveryEntry, entryMaker } from "@/src/lib/catalog-entry";

// The Save button leads a visitor to the sign-up page.
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	useRouter: () => ({ push: () => undefined }),
}));
const { CatalogEntryCard } = await import(
	"@/src/components/catalog-entry-card"
);

const TOOL: DiscoveryEntry = {
	_id: "e1",
	categories: ["Editors"],
	featured: false,
	kind: "tool",
	name: "Zed",
	pricing: "free",
	slug: "zed",
	sponsored: false,
	tagline: "A fast code editor",
};

const MADE: DiscoveryEntry = {
	...TOOL,
	brand: {
		logo: "https://cdn.example.com/zed.png",
		name: "Zed Industries",
		slug: "zed-industries",
		verified: true,
	},
};

const LINK_TAG_RE = /<a[\s>]|<\/a>/g;
const ARTICLE_RE = /<article[\s\S]*<\/article>/;
const MAKER_HREF = 'href="/publishers/zed-industries"';
const MAKER_ABOVE_RE =
	/class="[^"]*relative z-10[^"]*"[^>]*href="\/publishers\/zed-industries"/;
const LAYOUTS: EntryCardLayout[] = ["grid", "row", "compact"];

/** The deepest nesting of links in the markup: 1 when none sits in another. */
function linkDepth(html: string): number {
	let depth = 0;
	let deepest = 0;
	for (const tag of html.match(LINK_TAG_RE) ?? []) {
		depth += tag === "</a>" ? -1 : 1;
		deepest = Math.max(deepest, depth);
	}
	return deepest;
}

function render(entry: DiscoveryEntry, layout: EntryCardLayout): string {
	return renderToStaticMarkup(
		<CatalogEntryCard entry={entry} layout={layout} />
	);
}

describe("the maker on a tool card", () => {
	for (const layout of LAYOUTS) {
		test(`${layout}: the maker links to its profile, above the title link`, () => {
			const html = render(MADE, layout);
			expect(html.split(MAKER_HREF).length - 1).toBe(1);
			expect(html).toContain("Zed Industries");
			expect(html).toContain("Made by");
			// Above the stretched title link, so a click opens the profile.
			expect(html).toMatch(MAKER_ABOVE_RE);
			expect(html).toContain('href="/tools/zed"');
			expect(linkDepth(html)).toBe(1);
		});

		test(`${layout}: a card without a maker looks as before`, () => {
			const html = render(TOOL, layout);
			expect(html).not.toContain("/publishers/");
			expect(html).not.toContain("Made by");
			expect(html.startsWith("<article")).toBe(true);
		});
	}

	test("the gallery card keeps the maker outside its article", () => {
		const html = render(MADE, "grid");
		const article = html.match(ARTICLE_RE)?.[0] ?? "";
		expect(article).toContain('href="/tools/zed"');
		expect(article).not.toContain(MAKER_HREF);
		expect(html.startsWith("<div")).toBe(true);
	});

	test("the gallery card shows the maker's logo once", () => {
		const logo = 'src="https://cdn.example.com/zed.png"';
		expect(render(MADE, "grid").split(logo).length - 1).toBe(1);
		// A maker with no logo gets no second letter tile either.
		const bare = render(
			{ ...MADE, brand: { name: "acme", slug: "acme" } },
			"grid"
		);
		expect(bare).toContain('href="/publishers/acme"');
		expect(bare).not.toContain(">A</span>");
	});

	test("a maker without a logo shows its initial", () => {
		const html = render(
			{ ...MADE, brand: { name: "acme", slug: "acme" } },
			"row"
		);
		expect(html).toContain('href="/publishers/acme"');
		expect(html).toContain(">A</span>");
	});

	test("an empty tagline does not repeat the maker's name", () => {
		const html = render({ ...MADE, tagline: "" }, "grid");
		expect(html.split("Zed Industries").length - 1).toBe(1);
	});
});

describe("the Save button on a card", () => {
	for (const layout of LAYOUTS) {
		test(`${layout}: it is a bookmark that names the entry, not a heart`, () => {
			const html = render(TOOL, layout);
			expect(html).toContain('aria-label="Save Zed"');
			expect(html).toContain("lucide-bookmark");
			expect(html).not.toContain("lucide-heart");
			expect(html).not.toContain("text-red-");
		});
	}
});

describe("the picture of the first card", () => {
	const PUBLISHER: DiscoveryEntry = {
		...TOOL,
		ogImage: "https://github.com/dotnet.png",
		variant: "publisher",
	};

	test("loads at once when the card is first on the page", () => {
		const html = renderToStaticMarkup(
			<CatalogEntryCard entry={PUBLISHER} headingLevel="h2" priority />
		);
		expect(html).toContain('fetchPriority="high"');
		expect(html).not.toContain('loading="lazy"');
		expect(html).toContain("<h2");
	});

	test("waits until it comes near on every other card", () => {
		const html = renderToStaticMarkup(<CatalogEntryCard entry={PUBLISHER} />);
		expect(html).not.toContain('fetchPriority="high"');
		expect(html).toContain('loading="lazy"');
	});
});

describe("entryMaker", () => {
	test("keeps the card fields of a list item's brand", () => {
		expect(
			entryMaker({
				brand: {
					logo: "https://cdn.example.com/a.png",
					name: "Acme",
					slug: "acme",
					verified: false,
				},
			})
		).toEqual({
			logo: "https://cdn.example.com/a.png",
			name: "Acme",
			slug: "acme",
		});
	});

	test("no brand, or one without a name or slug, is no maker", () => {
		expect(entryMaker({})).toBeNull();
		expect(entryMaker({ brand: null })).toBeNull();
		expect(entryMaker({ brand: { name: "Acme" } })).toBeNull();
		expect(entryMaker({ brand: { name: "", slug: "acme" } })).toBeNull();
	});
});
