import {
	alternativesPath,
	categoryFromName,
	categoryLandingPath,
	isLandingKind,
	LANDING_LIST_PATHS,
	type LandingCategory,
	type LandingKind,
} from "@updatenight/types/landings";
import type { Metadata } from "next";
import { breadcrumbJsonLd } from "@/src/lib/json-ld";
import { categoryHref, kindListingPath } from "@/src/lib/kind-path";
import type {
	AlternativesData,
	CategoryLandingData,
	LandingEntry,
} from "./landings-readers";
import { buildMetadata } from "./metadata";
import { itemListJsonLd } from "./structured-data";

export {
	type AlternativesData,
	alternativesFromList,
	type CategoryLandingData,
	categoryLandingFromList,
	type EntryNewsItem,
	type LandingCount,
	type LandingEntry,
	type LandingPublisher,
	readAlternatives,
	readCategoryLanding,
	readEntryNews,
	readLandingEntry,
	readPublisherEntries,
} from "./landings-readers";

/**
 * Programmatic landing pages: category landings (/tools/category/<slug>) and
 * "alternatives to X" (/tools/<slug>/alternatives), for tools, skills and MCP
 * servers. Everything here is pure: the loaders are in landings-data.ts.
 * Every reader takes an API answer of unknown shape (an older API may lack
 * fields or the route) and gives "no data" instead of failing.
 */

export const LANDING_LABELS: Record<
	LandingKind,
	{ list: string; plural: string; singular: string }
> = {
	tool: { list: "Tools", plural: "tools", singular: "tool" },
	skill: {
		list: "Agent skills",
		plural: "agent skills",
		singular: "agent skill",
	},
	mcp: { list: "MCP servers", plural: "MCP servers", singular: "MCP server" },
};

/** "a", "a and b", "a, b and c". */
export function joinNames(names: readonly string[]): string {
	if (names.length <= 1) {
		return names[0] ?? "";
	}
	return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function countOf(n: number, kind: LandingKind): string {
	const label = LANDING_LABELS[kind];
	return `${n} published ${n === 1 ? label.singular : label.plural}`;
}

/**
 * The intro of a category landing, only from the data: the count, the
 * publishers with the most entries (with their real counts) and the newest
 * additions. No ranking claims, no adjectives.
 */
export function buildCategoryIntro(data: CategoryLandingData): string {
	const sentences = [
		data.count === 0
			? `Update Night lists no published ${LANDING_LABELS[data.kind].plural} in ${data.category.name} yet.`
			: `Update Night lists ${countOf(data.count, data.kind)} in ${data.category.name}.`,
	];
	// A publisher with one entry does not "have the most": naming three of
	// them with (1) each reads as filler, so only real leads are listed.
	const publishers = data.publishers
		.filter((item) => item.count > 1)
		.slice(0, 3);
	if (publishers.length > 0) {
		sentences.push(
			`${publishers.length === 1 ? "The publisher" : "Publishers"} with the most of them: ${joinNames(
				publishers.map((item) => `${item.name} (${item.count})`)
			)}.`
		);
	}
	if (data.newest.length > 0) {
		sentences.push(
			`Newest additions: ${joinNames(data.newest.map((item) => item.name))}.`
		);
	}
	return sentences.join(" ");
}

/** The intro of an alternatives page, only from the data. */
export function buildAlternativesIntro(data: AlternativesData): string {
	const label = LANDING_LABELS[data.kind];
	const categories = joinNames(data.entry.categories);
	if (data.count === 0) {
		return `No other published ${label.plural} on Update Night share a category with ${data.entry.name} yet.`;
	}
	const share = data.count === 1 ? "shares" : "share";
	const where = categories ? ` (${categories})` : "";
	return `${countOf(data.count, data.kind)} on Update Night ${share} a category with ${data.entry.name}${where}. The table compares them on what their listings state: publisher, pricing and source code.`;
}

const PRICING_LABELS: Record<string, string> = {
	free: "Free",
	freemium: "Freemium",
	paid: "Paid",
	"open-source": "Open source",
};

/** Label of a pricing tier; "Not stated" for unknown or missing tiers. */
export function pricingLabel(pricing: string): string {
	return PRICING_LABELS[pricing] ?? "Not stated";
}

/** What the listing says about the source code, nothing more. */
export function sourceLabel(
	entry: Pick<LandingEntry, "hasRepo" | "openSource">
) {
	if (entry.openSource) {
		return "Open source";
	}
	return entry.hasRepo ? "Public repository" : "Not listed";
}

/**
 * Link of a category chip on an entry page: the category landing for a
 * taxonomy category of a landing kind, otherwise the filtered list.
 */
export function categoryChipHref(kind: string, name: string): string {
	const category = categoryFromName(name);
	if (category && isLandingKind(kind)) {
		return categoryLandingPath(kind, category.slug);
	}
	return categoryHref(kind, name);
}

/** Site path of an entry page of a landing kind. */
export function landingEntryPath(kind: LandingKind, slug: string): string {
	return `${LANDING_LIST_PATHS[kind]}/${encodeURIComponent(slug)}`;
}

/**
 * "AI Agents tools". A category that already ends in the first words of the
 * kind does not say them twice: "Developer Tools", "MCP servers".
 */
export function categoryLandingTitle(data: {
	category: LandingCategory;
	kind: LandingKind;
}): string {
	const { name } = data.category;
	const words = LANDING_LABELS[data.kind].plural.split(" ");
	const spoken = ` ${name.toLowerCase()}`;
	for (let count = words.length; count > 0; count--) {
		const shared = words.slice(0, count).join(" ").toLowerCase();
		if (spoken.endsWith(` ${shared}`)) {
			return [name, ...words.slice(count)].join(" ");
		}
	}
	return [name, ...words].join(" ");
}

/** Metadata of a category landing; noindex while it is thin. */
export function categoryLandingMetadata(data: CategoryLandingData): Metadata {
	return buildMetadata({
		title: categoryLandingTitle(data),
		description: buildCategoryIntro(data),
		path: categoryLandingPath(data.kind, data.category.slug),
		noindex: !data.indexable,
	});
}

/** Metadata of an alternatives page; noindex while it is thin. */
export function alternativesMetadata(data: AlternativesData): Metadata {
	return buildMetadata({
		title: `Alternatives to ${data.entry.name}`,
		description: buildAlternativesIntro(data),
		path: alternativesPath(data.kind, data.entry.slug),
		image: `/og/${data.kind}/${encodeURIComponent(data.entry.slug)}`,
		imageAlt: data.entry.name,
		noindex: !data.indexable,
	});
}

/** ItemList and BreadcrumbList of a category landing. */
export function categoryLandingJsonLd(data: CategoryLandingData) {
	const path = categoryLandingPath(data.kind, data.category.slug);
	const list = LANDING_LABELS[data.kind].list;
	return [
		itemListJsonLd({
			name: categoryLandingTitle(data),
			path,
			items: data.items.map((item) => ({
				name: item.name,
				path: landingEntryPath(data.kind, item.slug),
			})),
		}),
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: list, path: kindListingPath(data.kind) },
			{ name: data.category.name, path },
		]),
	] as const;
}

/** ItemList and BreadcrumbList of an alternatives page. */
export function alternativesJsonLd(data: AlternativesData) {
	const path = alternativesPath(data.kind, data.entry.slug);
	const list = LANDING_LABELS[data.kind].list;
	return [
		itemListJsonLd({
			name: `Alternatives to ${data.entry.name}`,
			path,
			items: data.items.map((item) => ({
				name: item.name,
				path: landingEntryPath(data.kind, item.slug),
			})),
		}),
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: list, path: kindListingPath(data.kind) },
			{
				name: data.entry.name,
				path: landingEntryPath(data.kind, data.entry.slug),
			},
			{ name: "Alternatives", path },
		]),
	] as const;
}
