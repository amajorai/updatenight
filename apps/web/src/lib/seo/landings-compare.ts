import {
	COMPARISONS_PATH,
	comparisonPath,
} from "@updatenight/types/landing-compare";
import { isLandingKind, type LandingKind } from "@updatenight/types/landings";
import { formatTime } from "@updatenight/ui/lib/time-zone";
import type { Metadata } from "next";
import { breadcrumbJsonLd } from "@/src/lib/json-ld";
import { kindListingPath } from "@/src/lib/kind-path";
import { isRecord } from "../is-record";
import {
	LANDING_LABELS,
	landingEntryPath,
	numberText,
	pricingLabel,
	sentences,
	sourceLabel,
	updatedSentence,
} from "./landings-labels";
import {
	count,
	isoDate,
	type LandingEntry,
	type LandingPublisher,
	publisherOf,
	readLandingEntry,
	strings,
	text,
} from "./landings-readers";
import { buildMetadata } from "./metadata";
import { itemListJsonLd } from "./structured-data";

/**
 * Comparisons of two tools (/tools/compare/<a>-vs-<b>) and the overview of
 * every landing page, which says which comparisons are indexed. Pure: the
 * loaders are in landings-data.ts. Every fact comes from the two listings.
 */

export interface ComparisonSide extends LandingEntry {
	description: string;
	homepageUrl: string;
	keyFeatures: string[];
	limitations: string;
	pricingNotes: string;
	useCases: string;
}

export interface ComparisonData {
	a: ComparisonSide;
	b: ComparisonSide;
	/** The address part of the page, the same for both orders. */
	pair: string;
	/** The tags both listings have. */
	shared: string[];
	updatedAt: string | null;
}

export interface ComparisonLink {
	a: LandingPublisher;
	b: LandingPublisher;
	pair: string;
}

export interface OverviewPage extends LandingPublisher {
	count: number;
	kind: LandingKind;
}

/** What the landing pages hold, from /api/landings/overview. */
export interface LandingOverview {
	alternatives: OverviewPage[];
	alternativesTotal: number;
	categories: OverviewPage[];
	comparisons: ComparisonLink[];
	totals: Record<LandingKind, number>;
	updatedAt: string | null;
}

const WEB_ADDRESS = /^https?:\/\//i;

function readSide(value: unknown): ComparisonSide | null {
	const entry = readLandingEntry(value);
	if (!(entry && isRecord(value))) {
		return null;
	}
	const homepageUrl = text(value.homepageUrl);
	return {
		...entry,
		description: text(value.description),
		homepageUrl: WEB_ADDRESS.test(homepageUrl) ? homepageUrl : "",
		keyFeatures: strings(value.keyFeatures),
		limitations: text(value.limitations),
		pricingNotes: text(value.pricingNotes),
		useCases: text(value.useCases),
	};
}

/** An answer of /api/landings/compare, or null. */
export function readComparison(data: unknown): ComparisonData | null {
	if (!isRecord(data)) {
		return null;
	}
	const a = readSide(data.a);
	const b = readSide(data.b);
	const pair = text(data.pair);
	if (!(a && b && pair)) {
		return null;
	}
	return {
		a,
		b,
		pair,
		shared: strings(data.shared),
		updatedAt: isoDate(data.updatedAt),
	};
}

function readPages(value: unknown): OverviewPage[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((item) => {
		const named = publisherOf(item);
		if (!(named && isRecord(item))) {
			return [];
		}
		const total = count(item.count);
		const kind = text(item.kind);
		return total !== null && isLandingKind(kind)
			? [{ ...named, count: total, kind }]
			: [];
	});
}

function readLinks(value: unknown): ComparisonLink[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((item) => {
		if (!isRecord(item)) {
			return [];
		}
		const a = publisherOf(item.a);
		const b = publisherOf(item.b);
		const pair = text(item.pair);
		return a && b && pair ? [{ a, b, pair }] : [];
	});
}

/** An answer of /api/landings/overview, or null. */
export function readOverview(data: unknown): LandingOverview | null {
	if (!(isRecord(data) && isRecord(data.totals))) {
		return null;
	}
	const { totals } = data;
	const alternatives = readPages(data.alternatives);
	return {
		alternatives,
		alternativesTotal: count(data.alternativesTotal) ?? alternatives.length,
		categories: readPages(data.categories),
		comparisons: readLinks(data.comparisons),
		totals: {
			mcp: count(totals.mcp) ?? 0,
			skill: count(totals.skill) ?? 0,
			tool: count(totals.tool) ?? 0,
		},
		updatedAt: isoDate(data.updatedAt),
	};
}

/** The indexed comparisons any of these tools is in, without one pair. */
export function comparisonsOf(
	overview: LandingOverview | null,
	slugs: readonly string[],
	exceptPair = ""
): ComparisonLink[] {
	return (overview?.comparisons ?? []).filter(
		(item) =>
			item.pair !== exceptPair &&
			(slugs.includes(item.a.slug) || slugs.includes(item.b.slug))
	);
}

/**
 * Whether a comparison is one of the indexed set. Without the overview the
 * page stays as it is, so a short API failure takes nothing out of the index.
 */
export function isComparisonIndexable(
	overview: LandingOverview | null,
	pair: string
): boolean {
	return !overview || overview.comparisons.some((item) => item.pair === pair);
}

export function comparisonName(data: {
	a: { name: string };
	b: { name: string };
}): string {
	return `${data.a.name} vs ${data.b.name}`;
}

const PRICING_SAID: Record<string, string> = {
	free: "is free",
	freemium: "has a free plan",
	"open-source": "is open source",
	paid: "is paid",
};

function starsOf(entry: LandingEntry): string {
	const stars = entry.card?.stars;
	return stars === undefined ? "" : `has ${numberText(stars)} GitHub stars`;
}

function sideFacts(entry: LandingEntry): string {
	const said = [PRICING_SAID[entry.pricing] ?? "", starsOf(entry)].filter(
		Boolean
	);
	return said.length > 0 ? `${entry.name} ${said.join(" and ")}.` : "";
}

/** The intro: the price and the stars of both, and the date. */
export function buildComparisonIntro(data: ComparisonData): string {
	return sentences(
		sideFacts(data.a),
		sideFacts(data.b),
		updatedSentence(data.updatedAt)
	);
}

export interface ComparisonRow {
	a: string;
	b: string;
	label: string;
}

function dayOf(value: string | null | undefined): string {
	return formatTime(value, "date", "UTC") || "Not known";
}

/** The rows of the table, as plain text. */
export function comparisonRows({ a, b }: ComparisonData): ComparisonRow[] {
	const row = (label: string, of: (entry: ComparisonSide) => string) => ({
		label,
		a: of(a),
		b: of(b),
	});
	return [
		row("What it is", (entry) => entry.tagline || "Not listed"),
		row("Price", (entry) =>
			sentences(
				entry.pricingNotes
					? `${pricingLabel(entry.pricing)}.`
					: pricingLabel(entry.pricing),
				entry.pricingNotes
			)
		),
		row("Source code", sourceLabel),
		row("GitHub stars", (entry) =>
			entry.card?.stars === undefined
				? "Not listed"
				: numberText(entry.card.stars)
		),
		row("Last change in the repository", (entry) =>
			dayOf(entry.card?.pushedAt)
		),
		row("Publisher", (entry) => entry.publisher?.name ?? "Not listed"),
		row("Categories", (entry) => entry.categories.join(", ") || "Not listed"),
		row("On Update Night since", (entry) => dayOf(entry.publishedAt)),
	];
}

/** Metadata of a comparison; noindex outside the capped set. */
export function comparisonMetadata(
	data: ComparisonData,
	indexable: boolean
): Metadata {
	const features =
		data.a.keyFeatures.length > 0 && data.b.keyFeatures.length > 0;
	return buildMetadata({
		title: `${comparisonName(data)}: price, GitHub stars${features ? ", features" : ""}`,
		description: buildComparisonIntro(data),
		path: comparisonPath(data.pair),
		noindex: !indexable,
	});
}

const TOOLS_CRUMBS = [
	{ name: "Home", path: "/" },
	{ name: LANDING_LABELS.tool.list, path: kindListingPath("tool") },
	{ name: "Comparisons", path: COMPARISONS_PATH },
];

/** ItemList and BreadcrumbList of a comparison. */
export function comparisonJsonLd(data: ComparisonData) {
	const name = comparisonName(data);
	const path = comparisonPath(data.pair);
	return [
		itemListJsonLd({
			name,
			path,
			items: [data.a, data.b].map((entry) => ({
				name: entry.name,
				path: landingEntryPath("tool", entry.slug),
			})),
		}),
		breadcrumbJsonLd([...TOOLS_CRUMBS, { name, path }]),
	] as const;
}

export const COMPARISONS_TITLE = "AI tool comparisons";

/** The intro of the list of comparisons. */
export function buildComparisonsIntro(overview: LandingOverview | null) {
	const facts = "price, source code, GitHub stars and last update";
	if (!overview) {
		return `Pairs of similar tools side by side: ${facts}.`;
	}
	const total = overview.comparisons.length;
	return total === 0
		? "No two tools on Update Night have enough in common to compare yet."
		: sentences(
				`${numberText(total)} ${total === 1 ? "pair" : "pairs"} of similar tools side by side: ${facts}.`,
				updatedSentence(overview.updatedAt)
			);
}

/** Metadata of the list of comparisons; noindex while it is empty. */
export function comparisonsMetadata(
	overview: LandingOverview | null
): Metadata {
	return buildMetadata({
		title: COMPARISONS_TITLE,
		description: buildComparisonsIntro(overview),
		path: COMPARISONS_PATH,
		noindex: overview?.comparisons.length === 0,
	});
}

/** ItemList and BreadcrumbList of the list of comparisons. */
export function comparisonsJsonLd(overview: LandingOverview | null) {
	return [
		itemListJsonLd({
			name: COMPARISONS_TITLE,
			path: COMPARISONS_PATH,
			items: (overview?.comparisons ?? []).map((item) => ({
				name: comparisonName(item),
				path: comparisonPath(item.pair),
			})),
		}),
		breadcrumbJsonLd(TOOLS_CRUMBS),
	] as const;
}
