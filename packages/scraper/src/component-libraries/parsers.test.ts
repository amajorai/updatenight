import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MAX_REFS_BYTES, parseFirstRef, readFirstRef } from "./github-refs.ts";
import { parseGithubRepoUrl, parseGithubTree } from "./github-tree.ts";
import { isSkippedComponentSlug, toComponentSlug } from "./names.ts";
import {
	parseShadcnRegistry,
	registryCandidateUrls,
	registryInstallSnippet,
	registryItemUrl,
} from "./registry.ts";
import { componentPagesFromUrls, parseSitemap } from "./sitemap.ts";

const fixture = (name: string) =>
	readFileSync(join(import.meta.dir, "fixtures", name), "utf8");

describe("shadcn registry parsing", () => {
	it("reads the object form and keeps only ui, component and block items", () => {
		const registry = parseShadcnRegistry(fixture("registry-object.json"), 400);

		expect(registry?.name).toBe("aceternity");
		expect(registry?.homepage).toBe("https://ui.aceternity.com");
		expect(registry?.components).toEqual([
			{
				block: false,
				description:
					"A skewed grid layout with title, description and a header component.",
				itemName: "bento-grid",
				name: "Bento Grid",
				slug: "bento-grid",
			},
			{
				block: false,
				description:
					"A card perspective effect, hover over the card to elevate card elements.",
				itemName: "3d-card",
				name: "3d Card",
				slug: "3d-card",
			},
			{
				block: true,
				description: undefined,
				itemName: "hero-section-one",
				name: "Hero Section One",
				slug: "hero-section-one",
			},
		]);
	});

	it("reads the array form of /r/index.json", () => {
		const registry = parseShadcnRegistry(fixture("registry-index.json"), 400);

		expect(registry?.components.map((item) => [item.slug, item.block])).toEqual(
			[
				["accordion", false],
				["alert-dialog", false],
				["button", false],
				["dashboard-01", true],
			]
		);
	});

	it("caps the number of components and refuses documents that are not registries", () => {
		expect(
			parseShadcnRegistry(fixture("registry-index.json"), 2)?.components
		).toHaveLength(2);
		expect(parseShadcnRegistry("<html>Not found</html>", 400)).toBeUndefined();
		expect(parseShadcnRegistry('{"name":"x"}', 400)).toBeUndefined();
	});

	it("tries the homepage, its origin, the docs origin and the GitHub root in order", () => {
		expect(
			registryCandidateUrls({
				docsUrl: "https://docs.example.com/guide",
				github: { owner: "acme", repo: "ui" },
				homepageUrl: "https://example.com/ui/",
			})
		).toEqual([
			"https://example.com/ui/r/registry.json",
			"https://example.com/ui/registry.json",
			"https://example.com/ui/r/index.json",
			"https://example.com/r/registry.json",
			"https://example.com/registry.json",
			"https://example.com/r/index.json",
			"https://docs.example.com/r/registry.json",
			"https://docs.example.com/registry.json",
			"https://docs.example.com/r/index.json",
			"https://raw.githubusercontent.com/acme/ui/HEAD/registry.json",
		]);
		expect(
			registryCandidateUrls({ homepageUrl: "https://github.com/acme/ui" })
		).toEqual([]);
	});

	it("builds item URLs and install snippets", () => {
		const itemUrl = registryItemUrl(
			"https://magicui.design/r/registry.json",
			"marquee"
		);
		expect(itemUrl).toBe("https://magicui.design/r/marquee.json");
		expect(registryInstallSnippet(itemUrl as string, "marquee")).toBe(
			"npx shadcn@latest add https://magicui.design/r/marquee.json"
		);
		expect(
			registryInstallSnippet("https://ui.shadcn.com/r/button.json", "button")
		).toBe("npx shadcn@latest add button");
		expect(
			registryItemUrl(
				"https://raw.githubusercontent.com/acme/ui/HEAD/registry.json",
				"button"
			)
		).toBeUndefined();
	});
});

describe("component names", () => {
	it("turns names, file names and URL segments into slugs", () => {
		expect(toComponentSlug("DatePicker")).toBe("date-picker");
		expect(toComponentSlug("HTMLEditor")).toBe("html-editor");
		expect(toComponentSlug("Bento Grid")).toBe("bento-grid");
		expect(toComponentSlug("---")).toBeUndefined();
	});

	it("skips docs pages, helpers and demos", () => {
		for (const slug of ["index", "utils", "installation", "button-demo"]) {
			expect(isSkippedComponentSlug(slug)).toBe(true);
		}
		expect(isSkippedComponentSlug("button")).toBe(false);
	});
});

describe("sitemap parsing", () => {
	it("keeps one segment after the component prefixes on the same site", () => {
		const parsed = parseSitemap(
			fixture("sitemap.xml"),
			"https://ui.example.com/sitemap.xml"
		);
		expect(parsed.children).toEqual([]);
		expect(componentPagesFromUrls(parsed.urls, 400)).toEqual([
			{
				name: "Button",
				slug: "button",
				url: "https://ui.example.com/docs/components/button",
			},
			{
				name: "Date Picker",
				slug: "date-picker",
				url: "https://ui.example.com/docs/components/date-picker",
			},
			{
				name: "Marquee",
				slug: "marquee",
				url: "https://ui.example.com/components/marquee",
			},
			{
				name: "Spotlight",
				slug: "spotlight",
				url: "https://ui.example.com/ui/spotlight",
			},
		]);
	});

	it("takes no route pattern of the site's own code as a component", () => {
		expect(
			componentPagesFromUrls(
				[
					"https://ui.example.com/components/[...not-found]",
					"https://ui.example.com/components/%5Bslug%5D",
					"https://ui.example.com/components/dock",
				],
				400
			).map((page) => page.slug)
		).toEqual(["dock"]);
	});

	it("follows a sitemap index one level, same site only, docs maps first", () => {
		const parsed = parseSitemap(
			fixture("sitemap-index.xml"),
			"https://ui.example.com/sitemap.xml"
		);
		expect(parsed.urls).toEqual([]);
		expect(parsed.children).toEqual([
			"https://ui.example.com/sitemap-docs.xml",
			"https://ui.example.com/sitemap-blog.xml",
		]);
	});
});

describe("GitHub tree parsing", () => {
	it("finds component files under the known folders", () => {
		const tree = parseGithubTree(fixture("github-tree.json"), 400);

		expect(tree?.truncated).toBe(false);
		expect(tree?.components.map((item) => item.slug)).toEqual([
			"button",
			"date-picker",
			"card",
			"sheet",
			"tooltip",
			"popover",
		]);
		expect(tree?.components[1]?.name).toBe("Date Picker");
	});

	it("refuses an answer that is not a tree", () => {
		expect(parseGithubTree('{"message":"Not Found"}', 400)).toBeUndefined();
	});

	it("reads owner and repository from GitHub URLs only", () => {
		expect(parseGithubRepoUrl("https://github.com/acme/ui.git")).toEqual({
			owner: "acme",
			repo: "ui",
		});
		expect(
			parseGithubRepoUrl("https://github.com/acme/ui/tree/main/packages")
		).toEqual({ owner: "acme", repo: "ui" });
		expect(
			parseGithubRepoUrl(
				"https://github.com/acme/cli, https://github.com/acme/cli.git"
			)
		).toEqual({ owner: "acme", repo: "cli" });
		expect(parseGithubRepoUrl("https://github.com/acme/cli.git, ")).toEqual({
			owner: "acme",
			repo: "cli",
		});
		expect(
			parseGithubRepoUrl(`https://github.com/acme/${"x".repeat(101)}`)
		).toBeUndefined();
		expect(parseGithubRepoUrl("https://github.com/orgs/acme")).toBeUndefined();
		expect(parseGithubRepoUrl("https://gitlab.com/acme/ui")).toBeUndefined();
		expect(parseGithubRepoUrl("http://github.com/acme/ui")).toBeUndefined();
	});
});

const SHA = "8f3c2d1e0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5e";

function pkt(line: string): string {
	return (line.length + 4).toString(16).padStart(4, "0") + line;
}

function advertisement(extraRefs: number): string {
	const refs = Array.from({ length: extraRefs }, (_, index) =>
		pkt(`${SHA} refs/tags/v${index}.0.0\n`)
	).join("");
	return (
		pkt("# service=git-upload-pack\n") +
		"0000" +
		pkt(
			`${SHA} HEAD\0multi_ack thin-pack side-band symref=HEAD:refs/heads/main agent=git/github-g1\n`
		) +
		refs +
		"0000"
	);
}

describe("git info/refs first line", () => {
	it("reads the HEAD commit and default branch", () => {
		expect(parseFirstRef(new TextEncoder().encode(advertisement(2)))).toEqual({
			defaultBranch: "main",
			empty: false,
			refName: "HEAD",
			sha: SHA,
		});
	});

	it("asks for more bytes while the first ref line is incomplete", () => {
		const bytes = new TextEncoder().encode(advertisement(0));
		expect(parseFirstRef(bytes.subarray(0, 40))).toBeUndefined();
	});

	it("reads an empty repository and refuses other content", () => {
		const empty = new TextEncoder().encode(
			pkt("# service=git-upload-pack\n") +
				"0000" +
				pkt(`${"0".repeat(40)} capabilities^{}\0agent=git/github\n`)
		);
		expect(parseFirstRef(empty)).toMatchObject({ empty: true, sha: undefined });
		expect(() =>
			parseFirstRef(new TextEncoder().encode("<!DOCTYPE html><html>"))
		).toThrow("Not a git upload-pack advertisement");
	});

	it("stops reading a large advertisement after the first line, within 64 KB", async () => {
		const text = advertisement(5000);
		expect(text.length).toBeGreaterThan(MAX_REFS_BYTES * 3);
		let chunksRead = 0;
		let destroyed = false;
		const bytes = new TextEncoder().encode(text);
		const response = {
			*[Symbol.iterator]() {
				for (let offset = 0; offset < bytes.length; offset += 16_384) {
					chunksRead++;
					yield bytes.subarray(offset, offset + 16_384);
				}
			},
			destroy() {
				destroyed = true;
			},
		};
		const first = await readFirstRef(response as never);

		expect(first.sha).toBe(SHA);
		expect(chunksRead).toBe(1);
		expect(destroyed).toBe(true);
	});

	it("gives up when the first line does not fit in 64 KB", async () => {
		const huge = pkt(`${SHA} HEAD\0${"x".repeat(60_000)}\n`);
		const bytes = new TextEncoder().encode(
			`${pkt("# service=git-upload-pack\n")}0000${huge}${huge}`
		);
		// One pkt-line always fits in 64 KB, so fill the cap with flush packets.
		const tooLong = new TextEncoder().encode("0000".repeat(20_000));
		const responseOf = (data: Uint8Array) => ({
			*[Symbol.iterator]() {
				for (let offset = 0; offset < data.length; offset += 8192) {
					yield data.subarray(offset, offset + 8192);
				}
			},
			destroy() {
				// nothing to free
			},
		});
		expect((await readFirstRef(responseOf(bytes) as never)).sha).toBe(SHA);
		await expect(readFirstRef(responseOf(tooLong) as never)).rejects.toThrow(
			"64 KB"
		);
	});
});
