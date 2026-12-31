import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	PublicFetchError,
	type PublicRequestOptions,
} from "../component-libraries.ts";
import {
	allowSiteRedirect,
	type DiscoveryNetwork,
	discoverLibraryComponents,
	enrichComponents,
} from "./discover.ts";

const fixture = (name: string) =>
	readFileSync(join(import.meta.dir, "fixtures", name), "utf8");

interface Recorded {
	options?: PublicRequestOptions;
	url: string;
}

/** A network that answers from a URL map and 404s everything else. */
function fakeNetwork(
	texts: Record<string, string>,
	pages: Record<string, string> = {},
	errors: Record<string, PublicFetchError> = {}
): DiscoveryNetwork & { calls: Recorded[] } {
	const calls: Recorded[] = [];
	const answer = (url: string, table: Record<string, string>) => {
		const error = errors[url];
		if (error) {
			throw error;
		}
		const text = table[url];
		if (text === undefined) {
			throw new PublicFetchError(
				"Component page returned HTTP 404",
				"http",
				404
			);
		}
		return text;
	};
	return {
		calls,
		assertPublicHttpsUrl: async (url) => new URL(url),
		fetchHtml: (url) => {
			calls.push({ url });
			return Promise.resolve().then(() => ({
				html: answer(url, pages),
				url,
			}));
		},
		fetchText: (url, _types, options) => {
			calls.push({ options, url });
			return Promise.resolve().then(() => ({
				text: answer(url, texts),
				url,
			}));
		},
	};
}

const library = {
	homepageUrl: "https://ui.example.com",
	repoUrl: "https://github.com/acme/ui",
};

describe("component discovery sources", () => {
	it("stops at the registry and adds install snippets and sitemap docs pages", async () => {
		const network = fakeNetwork({
			"https://ui.example.com/r/registry.json": fixture("registry-object.json"),
			"https://ui.example.com/r/bento-grid.json": "{}",
			"https://ui.example.com/sitemap.xml":
				"<urlset><url><loc>https://ui.example.com/docs/components/bento-grid</loc></url></urlset>",
		});
		const result = await discoverLibraryComponents(library, network);

		expect(result.source).toBe("registry");
		expect(result.sourceUrl).toBe("https://ui.example.com/r/registry.json");
		expect(result.components.map((item) => item.slug)).toEqual([
			"bento-grid",
			"3d-card",
			"hero-section-one",
		]);
		expect(result.components[0]).toMatchObject({
			docsUrl: "https://ui.example.com/docs/components/bento-grid",
			installSnippet:
				"npx shadcn@latest add https://ui.example.com/r/bento-grid.json",
		});
		expect(result.components[1]?.docsUrl).toBeUndefined();
		// No GitHub call when an earlier source answered.
		expect(network.calls.some((call) => call.url.includes("github"))).toBe(
			false
		);
	});

	it("falls back to the sitemap, then the HTML index, then the GitHub tree", async () => {
		const sitemap = await discoverLibraryComponents(
			library,
			fakeNetwork({
				"https://ui.example.com/sitemap.xml": fixture("sitemap.xml"),
			})
		);
		expect(sitemap.source).toBe("sitemap");
		expect(sitemap.components.map((item) => item.slug)).toEqual([
			"button",
			"date-picker",
			"marquee",
			"spotlight",
		]);
		expect(sitemap.notes[0]).toContain("registry: HTTP 404");

		const html = await discoverLibraryComponents(
			library,
			fakeNetwork(
				{},
				{
					"https://ui.example.com/components":
						'<a href="/components/alert">Alert</a><a href="/components/installation">Install</a>',
				}
			)
		);
		expect(html.source).toBe("html");
		expect(html.components).toEqual([
			{
				block: false,
				docsUrl: "https://ui.example.com/components/alert",
				name: "Alert",
				slug: "alert",
			},
		]);

		const network = fakeNetwork({
			"https://api.github.com/repos/acme/ui/git/trees/HEAD?recursive=1":
				fixture("github-tree.json"),
		});
		network.githubToken = "token-value";
		const tree = await discoverLibraryComponents(library, network);
		expect(tree.source).toBe("tree");
		expect(tree.components).toHaveLength(6);
		const treeCall = network.calls.find((call) =>
			call.url.startsWith("https://api.github.com/")
		);
		expect(treeCall?.options?.hostHeaders).toEqual({
			headers: { Authorization: "Bearer token-value" },
			host: "api.github.com",
		});
		expect(
			treeCall?.options?.allowRedirect?.(
				new URL("https://api.github.com/a"),
				new URL("https://evil.example/")
			)
		).toBe(false);
	});

	it("names the sources it could not read, not the ones that are not there", async () => {
		const root = "https://ui.example.com/sitemap.xml";
		const child = "https://ui.example.com/sitemap-blocks.xml";
		const down = (status: number) =>
			new PublicFetchError(`HTTP ${status}`, "http", status);
		const registry = "https://ui.example.com/r/registry.json";
		const timedOut = await discoverLibraryComponents(
			library,
			fakeNetwork(
				{ [root]: fixture("sitemap.xml") },
				{},
				{ [registry]: down(503) }
			)
		);
		expect(timedOut).toMatchObject({ source: "sitemap", unread: ["registry"] });

		const gone = await discoverLibraryComponents(
			library,
			fakeNetwork({ [root]: fixture("sitemap.xml") })
		);
		expect(gone).toMatchObject({ source: "sitemap", unread: [] });

		const pages = "https://ui.example.com/sitemap-pages.xml";
		const half = await discoverLibraryComponents(
			library,
			fakeNetwork(
				{
					[pages]: fixture("sitemap.xml"),
					[root]: `<sitemapindex><sitemap><loc>${pages}</loc></sitemap><sitemap><loc>${child}</loc></sitemap></sitemapindex>`,
				},
				{},
				{ [child]: down(500) }
			)
		);
		expect(half).toMatchObject({ source: "sitemap", unread: ["sitemap"] });
	});

	it("stops the tree source for the run after a rate limit answer", async () => {
		const treeUrl =
			"https://api.github.com/repos/acme/ui/git/trees/HEAD?recursive=1";
		const network = fakeNetwork(
			{},
			{},
			{ [treeUrl]: new PublicFetchError("limit", "http", 403) }
		);
		const state = {};
		const first = await discoverLibraryComponents(library, network, state);
		const second = await discoverLibraryComponents(
			{ ...library, repoUrl: "https://github.com/acme/other" },
			network,
			state
		);

		expect(first.source).toBe("none");
		expect(second.source).toBe("none");
		expect(second.notes.at(-1)).toBe(
			"tree: skipped, GitHub API rate limit (HTTP 403)"
		);
		expect(
			network.calls.filter((call) =>
				call.url.startsWith("https://api.github.com/")
			)
		).toHaveLength(1);
	});

	it("follows registry redirects only on the same site or a known host", () => {
		const from = new URL("https://example.com/r/registry.json");
		expect(
			allowSiteRedirect(
				from,
				new URL("https://www.example.com/r/registry.json")
			)
		).toBe(true);
		expect(
			allowSiteRedirect(from, new URL("https://ui.example.com/r/registry.json"))
		).toBe(true);
		expect(
			allowSiteRedirect(
				from,
				new URL("https://raw.githubusercontent.com/a/b/HEAD/registry.json")
			)
		).toBe(true);
		expect(
			allowSiteRedirect(from, new URL("https://example.net/r/registry.json"))
		).toBe(false);
		expect(allowSiteRedirect(from, new URL("https://notexample.com/"))).toBe(
			false
		);
	});
});

describe("component page enrichment", () => {
	it("tells a page that did not answer from one that is gone", async () => {
		const docs = "https://ui.example.com/docs/components";
		const network = fakeNetwork(
			{},
			{},
			{ [`${docs}/a`]: new PublicFetchError("HTTP 500", "http", 500) }
		);
		const enriched = await enrichComponents(
			library,
			["a", "b"].map((slug) => ({
				block: false,
				docsUrl: `${docs}/${slug}`,
				name: slug,
				slug,
			})),
			network,
			"sitemap"
		);
		expect(enriched.map((item) => item.pageUnread)).toEqual([true, false]);
	});

	const page = (title: string, description: string, image: string) =>
		`<title>${title}</title><h1>${title}</h1><meta property="og:description" content="${description}"><meta property="og:image" content="${image}">`;

	it("does not take a page picture that is dead", async () => {
		const docsUrl = "https://ui.example.com/docs/components/dock";
		const image = "https://ui.example.com/og/dock.png";
		const network = fakeNetwork(
			{},
			{ [docsUrl]: page("Dock", "A macOS style dock.", image) }
		);
		network.isDeadPicture = (url) => Promise.resolve(url === image);
		const [dock] = await enrichComponents(
			library,
			[{ block: false, docsUrl, name: "dock", slug: "dock" }],
			network,
			"sitemap"
		);
		expect(dock).toMatchObject({
			name: "Dock",
			image: undefined,
			preview: undefined,
		});
	});

	it("names a component without its library or an unfilled template", async () => {
		const at = (slug: string) =>
			`https://ui.example.com/docs/components/${slug}`;
		const enriched = await enrichComponents(
			{ ...library, name: "Example UI" },
			["dock", "beam"].map((slug) => ({
				block: false,
				docsUrl: at(slug),
				name: slug,
				slug,
			})),
			fakeNetwork(
				{},
				{
					[at("dock")]: page("Mac Dock | Example UI", "A dock.", "/dock.png"),
					[at("beam")]: page("{{mediatitle}}", "A beam.", "/beam.png"),
				}
			),
			"sitemap"
		);
		expect(enriched.map((item) => item.name)).toEqual(["Mac Dock", "beam"]);
	});

	it("takes page media and descriptions but not the site defaults many pages share", async () => {
		const pages: Record<string, string> = {};
		for (const slug of ["a", "b", "c"]) {
			pages[`https://ui.example.com/docs/components/${slug}`] = page(
				`Comp ${slug.toUpperCase()}`,
				"The best UI library",
				"https://ui.example.com/og.png"
			);
		}
		pages["https://ui.example.com/docs/components/d"] = page(
			"Dock",
			"A macOS style dock.",
			"https://ui.example.com/og/dock.png"
		);
		const components = ["a", "b", "c", "d", "e"].map((slug) => ({
			block: false,
			docsUrl: `https://ui.example.com/docs/components/${slug}`,
			name: slug,
			slug,
		}));
		const enriched = await enrichComponents(
			library,
			components,
			fakeNetwork({}, pages),
			"sitemap"
		);

		expect(enriched[0]).toMatchObject({
			name: "Comp A",
			description: undefined,
			image: undefined,
			preview: undefined,
		});
		expect(enriched[3]).toMatchObject({
			name: "Dock",
			description: "A macOS style dock.",
			image: "https://ui.example.com/og/dock.png",
			preview: { type: "image", url: "https://ui.example.com/og/dock.png" },
		});
		// A sitemap link that did not answer keeps its URL.
		expect(enriched[4]?.docsUrl).toBe(
			"https://ui.example.com/docs/components/e"
		);

		const guessed = await enrichComponents(
			library,
			components.slice(4),
			fakeNetwork({}, pages),
			"registry"
		);
		expect(guessed[0]?.docsUrl).toBeUndefined();
	});
});
