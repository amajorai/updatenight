import { describe, expect, test } from "bun:test";
import {
	compactCount,
	pickRailSponsor,
	railEntryHref,
	railEntryLogo,
	starredEntries,
	topOutlets,
	webUrl,
	weekTopics,
} from "./home-rail-data";

const entry = {
	kind: "tool",
	name: "Hindsight",
	slug: "hindsight",
	tagline: "Agent memory",
};

describe("home rail data", () => {
	test("a tool's logo is its maker's, else its repository owner's, else none", () => {
		expect(
			railEntryLogo({ ...entry, brand: { logo: "https://x.dev/logo.png" } })
		).toBe("https://x.dev/logo.png");
		expect(
			railEntryLogo({
				...entry,
				brand: { logo: null },
				repoUrl: "https://github.com/vectorize-io/hindsight",
			})
		).toBe("https://github.com/vectorize-io.png?size=96");
		expect(railEntryLogo(entry)).toBeUndefined();
		expect(
			railEntryLogo({
				...entry,
				brand: { logo: null },
				logo: "https://cdn.example.com/own.png",
				repoUrl: "https://github.com/vectorize-io/hindsight",
			})
		).toBe("https://cdn.example.com/own.png");
		expect(
			railEntryLogo({
				...entry,
				brand: { logo: "https://x.dev/logo.png" },
				logo: "https://cdn.example.com/own.png",
			})
		).toBe("https://x.dev/logo.png");
		expect(
			railEntryLogo({ ...entry, brand: { logo: "javascript:alert(1)" } })
		).toBeUndefined();
	});

	test("only a live home page placement with a name and a web address is shown", () => {
		const home = {
			adCopy: "  Ship faster.  ",
			companyName: "Acme",
			ctaUrl: "https://acme.dev/?ref=un",
			logoUrl: "https://acme.dev/logo.png",
			slot: "platinum",
		};
		expect(pickRailSponsor([])).toBeNull();
		expect(pickRailSponsor([{ ...home, slot: "starter" }])).toBeNull();
		expect(pickRailSponsor([{ ...home, companyName: " " }])).toBeNull();
		expect(
			pickRailSponsor([{ ...home, ctaUrl: "ftp://acme.dev", websiteUrl: "" }])
		).toBeNull();
		expect(pickRailSponsor([{ ...home, slot: "newsletter" }, home])).toEqual({
			copy: "Ship faster.",
			cta: "Visit Acme",
			href: "https://acme.dev/?ref=un",
			logo: "https://acme.dev/logo.png",
			name: "Acme",
		});
		expect(
			pickRailSponsor([
				{
					...home,
					ctaText: "Try it",
					ctaUrl: undefined,
					websiteUrl: "https://acme.dev",
				},
			])?.href
		).toBe("https://acme.dev/");
	});

	test("outlets without stories and odd topics are left out", () => {
		const outlets = [
			{ name: "OpenAI", newsCount: 125, slug: "openai" },
			{ name: "Quiet", newsCount: 0, slug: "quiet" },
			{ name: "The Verge", newsCount: 51, slug: "the-verge" },
		];
		expect(topOutlets(outlets, 3).map((o) => o.slug)).toEqual([
			"openai",
			"the-verge",
		]);
		expect(
			weekTopics([
				{ count: 4, name: "update" },
				{ count: 9, name: "launch" },
				{ count: 3, name: "made-up" },
				{ count: 0, name: "funding" },
				{ count: 53, name: "other" },
			]).map((t) => t.name)
		).toEqual(["launch", "update"]);
	});

	test("most starred keeps entries with stars and a page", () => {
		const repo = "https://github.com/sindresorhus/awesome";
		const rows = [
			{ ...entry, github: { stars: 549_779 }, repoUrl: repo, slug: "awesome" },
			{ ...entry, slug: "no-stars" },
			{
				...entry,
				github: { stars: 10 },
				kind: "odd",
				repoUrl: repo,
				slug: "x",
			},
			{
				...entry,
				github: { stars: 66_201 },
				kind: "mcp",
				repoUrl: repo,
				slug: "context7",
			},
		];
		expect(starredEntries(rows, 3).map((row) => row.slug)).toEqual([
			"awesome",
			"context7",
		]);
		expect(railEntryHref(rows[3] ?? entry)).toBe("/mcp/context7");
		expect(compactCount(549_779)).toBe("550K");
		expect(compactCount(1234)).toBe("1.2K");
		expect(webUrl("mailto:a@b.c")).toBeUndefined();
	});
});
