import {
	alternativesPath,
	categoryFromName,
	categoryLandingPath,
	isLandingKind,
} from "@updatenight/types/landings";
import type { Metadata } from "next";
import { breadcrumbJsonLd } from "@/src/lib/json-ld";
import { categoryHref, kindListingPath } from "@/src/lib/kind-path";
import {
	joinNames,
	LANDING_LABELS,
	landingEntryPath,
	numberText,
	pricingCounts,
	pricingSummary,
	sentences,
	updatedSentence,
} from "./landings-labels";
import type { AlternativesData } from "./landings-readers";
import { buildMetadata } from "./metadata";
import { itemListJsonLd } from "./structured-data";

export {
	type Answer,
	answersJsonLd,
	buildCategoryIntro,
	categoryAnswers,
	categoryLandingJsonLd,
	categoryLandingMetadata,
	categoryLandingTitle,
	categoryNoun,
	categorySearchTitle,
	isRankedByStars,
	rankingRule,
} from "./landings-best";
export {
	joinNames,
	LANDING_LABELS,
	landingEntryPath,
	numberText,
	pricingLabel,
	sourceLabel,
} from "./landings-labels";
export {
	type AlternativesData,
	alternativesFromList,
	type CategoryFacts,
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
 * Programmatic landing pages: category landings (/tools/category/<slug>, in
 * landings-best.ts), "X alternatives" (/tools/<slug>/alternatives) and
 * comparisons (landings-compare.ts). Everything here is pure: the loaders are
 * in landings-data.ts. Every reader takes an API answer of unknown shape (an
 * older API may lack fields or the route) and gives "no data" instead of
 * failing.
 */

/** The closest names an intro gives. */
const CLOSEST_NAMES = 3;

/** The title: "T3 Code alternatives: 24 tools compared". */
export function alternativesTitle(data: AlternativesData): string {
	const title = `${data.entry.name} alternatives`;
	return data.indexable
		? `${title}: ${data.items.length} ${LANDING_LABELS[data.kind].plural} compared`
		: title;
}

/**
 * The intro of an alternatives page: how many it compares, what they cost,
 * the closest names and the date. Every number counts the rows of the page.
 */
export function buildAlternativesIntro(data: AlternativesData): string {
	const { plural, singular } = LANDING_LABELS[data.kind];
	const { name } = data.entry;
	const shown = data.items.length;
	if (shown === 0) {
		return sentences(
			`No published ${singular} on Update Night is a close match for ${name} yet.`,
			data.similar.length > 0
				? `These ${plural} are in the same categories.`
				: ""
		);
	}
	const pricing = pricingSummary(pricingCounts(data.items));
	const all =
		data.count > shown
			? `The ${shown} closest of ${numberText(data.count)} ${plural}`
			: `${shown} ${shown === 1 ? singular : plural} close to ${name}`;
	return sentences(
		`${all}${pricing ? `: ${pricing}` : ""}.`,
		`Closest to ${name}: ${joinNames(
			data.items.slice(0, CLOSEST_NAMES).map((item) => item.name)
		)}.`,
		updatedSentence(data.updatedAt)
	);
}

/** How the alternatives are chosen. Shown under the table. */
export function alternativesRule(data: AlternativesData): string {
	return `An entry is listed when it does the same kind of work as ${data.entry.name}: it is in one of its categories and shares the tags that say what it does. The closest match comes first, then the one with more GitHub stars. Sponsors do not move up.`;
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

/** Metadata of an alternatives page; noindex while it is thin. */
export function alternativesMetadata(data: AlternativesData): Metadata {
	return buildMetadata({
		title: alternativesTitle(data),
		description: buildAlternativesIntro(data),
		path: alternativesPath(data.kind, data.entry.slug),
		image: `/og/${data.kind}/${encodeURIComponent(data.entry.slug)}`,
		imageAlt: data.entry.name,
		noindex: !data.indexable,
	});
}

/** ItemList and BreadcrumbList of an alternatives page. */
export function alternativesJsonLd(data: AlternativesData) {
	const path = alternativesPath(data.kind, data.entry.slug);
	const list = LANDING_LABELS[data.kind].list;
	return [
		itemListJsonLd({
			name: `${data.entry.name} alternatives`,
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
