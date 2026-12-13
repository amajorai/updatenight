import { describe, expect, test } from "bun:test";
import { formatSharedAt } from "@updatenight/ui/components/entry-card";
import {
	cartItemForEntry,
	type DiscoveryEntry,
	entryFeedPicture,
	entryHref,
	entryOwnLogo,
	isComponentPage,
} from "./catalog-entry";

describe("entryOwnLogo", () => {
	test("reads an https logo and nothing else", () => {
		expect(entryOwnLogo({ logo: " https://cdn.example.com/a.png " })).toBe(
			"https://cdn.example.com/a.png"
		);
		expect(entryOwnLogo({ logo: "http://cdn.example.com/a.png" })).toBe(
			undefined
		);
		expect(entryOwnLogo({ logo: "javascript:alert(1)" })).toBe(undefined);
		expect(entryOwnLogo({ logo: "" })).toBe(undefined);
		expect(entryOwnLogo({ logo: 7 })).toBe(undefined);
		expect(entryOwnLogo({})).toBe(undefined);
	});
});

const base: DiscoveryEntry = {
	_id: "abc",
	categories: [],
	featured: false,
	kind: "tool",
	name: "Webwright",
	pricing: "free",
	slug: "webwright",
	sponsored: false,
	tagline: "Browser agent",
};

describe("entryHref", () => {
	test("links each kind to its detail route", () => {
		expect(entryHref(base)).toBe("/tools/webwright");
		expect(entryHref({ ...base, kind: "skill" })).toBe("/skills/webwright");
		expect(entryHref({ ...base, kind: "mcp" })).toBe("/mcp/webwright");
		expect(entryHref({ ...base, kind: "component-library" })).toBe(
			"/libraries/webwright"
		);
	});

	test("links a component to its page inside the library", () => {
		expect(
			entryHref({
				...base,
				kind: "component",
				componentLibrarySlug: "shadcn-ui",
				componentSlug: "button",
			})
		).toBe("/libraries/shadcn-ui/button");
	});

	test("prefers an explicit href (publisher cards)", () => {
		expect(entryHref({ ...base, href: "/publishers/acme" })).toBe(
			"/publishers/acme"
		);
	});
});

describe("cartItemForEntry", () => {
	test("builds a stack item keyed by kind and id", () => {
		expect(cartItemForEntry(base)).toEqual({
			href: "/tools/webwright",
			id: "tool:abc",
			kind: "tool",
			name: "Webwright",
			tagline: "Browser agent",
		});
	});

	test("carries the logo its card draws: the maker's, else its own", () => {
		const own = "https://cdn.example.com/webwright.png";
		const maker = "https://cdn.example.com/acme.png";
		expect(cartItemForEntry({ ...base, logo: own }).logo).toBe(own);
		expect(
			cartItemForEntry({
				...base,
				brand: { logo: maker, name: "Acme", slug: "acme" },
				logo: own,
			}).logo
		).toBe(maker);
		expect("logo" in cartItemForEntry(base)).toBe(false);
	});
});

describe("isComponentPage", () => {
	test("needs both library and component slugs", () => {
		expect(isComponentPage({ ...base, kind: "component" })).toBe(false);
		expect(
			isComponentPage({
				...base,
				kind: "component",
				componentLibrarySlug: "a",
				componentSlug: "b",
			})
		).toBe(true);
	});
});

describe("entryFeedPicture", () => {
	const githubCard =
		"https://opengraph.githubassets.com/0a1b2c/github/spec-kit";
	const cardCopy = "https://cdn.example.com/covers/tool/spec-kit-card.png";
	const share = "https://cdn.example.com/covers/tool/cursor.png";
	const shot = "https://cdn.example.com/shots/cursor-1.png";

	test("leads with the share image, else the first screenshot", () => {
		expect(entryFeedPicture({ ogImage: share, screenshots: [shot] })).toBe(
			share
		);
		expect(entryFeedPicture({ screenshots: [shot] })).toBe(shot);
		expect(entryFeedPicture({})).toBe(undefined);
		expect(entryFeedPicture({ ogImage: "", screenshots: [] })).toBe(undefined);
	});

	test("puts a picture of the entry before GitHub's preview card", () => {
		expect(entryFeedPicture({ ogImage: githubCard, screenshots: [shot] })).toBe(
			shot
		);
		expect(entryFeedPicture({ ogImage: cardCopy, screenshots: [shot] })).toBe(
			shot
		);
	});

	test("shows GitHub's preview card when the entry has nothing else", () => {
		expect(entryFeedPicture({ ogImage: githubCard })).toBe(githubCard);
		expect(entryFeedPicture({ ogImage: cardCopy })).toBe(cardCopy);
		expect(
			entryFeedPicture({ ogImage: cardCopy, screenshots: [githubCard] })
		).toBe(cardCopy);
		expect(entryFeedPicture({ screenshots: ["", githubCard] })).toBe(
			githubCard
		);
	});
});

describe("formatSharedAt", () => {
	test("formats month and year in UTC", () => {
		expect(formatSharedAt("2026-11-27T10:00:00.000Z")).toBe("Shared Nov 2026");
		expect(formatSharedAt(new Date("2025-01-01T00:00:00.000Z"))).toBe(
			"Shared Jan 2025"
		);
	});

	test("returns null when the date is missing or invalid", () => {
		expect(formatSharedAt(undefined)).toBeNull();
		expect(formatSharedAt(null)).toBeNull();
		expect(formatSharedAt("not a date")).toBeNull();
	});
});
