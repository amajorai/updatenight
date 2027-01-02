import {
	categoryLandingPath,
	isCategoryLandingIndexable,
	type LandingKind,
} from "@updatenight/types/landings";
import type { CatalogCategorySlug } from "@updatenight/types/taxonomy";
import type { Metadata } from "next";
import { breadcrumbJsonLd } from "@/src/lib/json-ld";
import { kindListingPath } from "@/src/lib/kind-path";
import {
	joinNames,
	LANDING_LABELS,
	landingEntryPath,
	numberText,
	pricingSummary,
	sentences,
	updatedSentence,
} from "./landings-labels";
import type { CategoryLandingData } from "./landings-readers";
import { buildMetadata } from "./metadata";
import { itemListJsonLd } from "./structured-data";

/**
 * The words of a category landing ("Best AI agent tools"): its name, its
 * stated order, its intro and its answers. Everything is said from the facts
 * the API counted; a fact that is missing is not mentioned.
 */

/** What people call the tools of a category, and its topic for other kinds. */
const CATEGORY_WORDS: Record<
	CatalogCategorySlug,
	{ tools: string; topic: string }
> = {
	"agent-skills": { tools: "agent skill tools", topic: "agents" },
	"ai-agents": { tools: "AI agent tools", topic: "AI agents" },
	"ar-and-vr": { tools: "AR and VR tools", topic: "AR and VR" },
	"audio-and-voice": {
		tools: "audio and voice tools",
		topic: "audio and voice",
	},
	automation: { tools: "automation tools", topic: "automation" },
	backend: { tools: "backend tools", topic: "backend work" },
	"coding-assistants": {
		tools: "AI coding assistants",
		topic: "coding assistants",
	},
	"data-and-analytics": {
		tools: "data and analytics tools",
		topic: "data and analytics",
	},
	databases: { tools: "database tools", topic: "databases" },
	design: { tools: "design tools", topic: "design" },
	"desktop-and-os": {
		tools: "desktop and OS tools",
		topic: "the desktop",
	},
	"developer-tools": { tools: "developer tools", topic: "developers" },
	"devops-and-cloud": {
		tools: "DevOps and cloud tools",
		topic: "DevOps and cloud",
	},
	frontend: { tools: "frontend tools", topic: "frontend work" },
	"game-dev": { tools: "game development tools", topic: "game development" },
	"hardware-and-iot": {
		tools: "hardware and IoT tools",
		topic: "hardware and IoT",
	},
	"image-and-video": {
		tools: "image and video tools",
		topic: "images and video",
	},
	learning: { tools: "learning resources", topic: "learning" },
	"llms-and-models": { tools: "LLM and model tools", topic: "LLMs and models" },
	"machine-learning": {
		tools: "machine learning tools",
		topic: "machine learning",
	},
	mcp: { tools: "MCP tools", topic: "MCP" },
	mobile: { tools: "mobile development tools", topic: "mobile development" },
	"mobile-apps": { tools: "mobile apps", topic: "mobile apps" },
	productivity: { tools: "productivity tools", topic: "productivity" },
	"rag-and-search": { tools: "RAG and search tools", topic: "RAG and search" },
	security: { tools: "security tools", topic: "security" },
	"ui-components": { tools: "UI component tools", topic: "UI components" },
	web3: { tools: "Web3 tools", topic: "Web3" },
};

/** The category that holds every entry of a kind. */
const OWN_CATEGORY = { mcp: "mcp", skill: "agent-skills" } as const;

/** All a category is called by, so a list of pages can be named with it too. */
interface CategoryOfKind {
	category: { name: string; slug: string };
	kind: LandingKind;
}

function capitalised(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "AI agent tools", "MCP servers for databases": a category in plain words. */
export function categoryNoun(
	kind: LandingKind,
	category: CategoryOfKind["category"]
): string {
	const words = CATEGORY_WORDS[category.slug as CatalogCategorySlug];
	const { plural } = LANDING_LABELS[kind];
	if (kind === "tool") {
		return words?.tools ?? `${category.name} tools`;
	}
	// The category that names the kind adds nothing to it.
	if (category.slug === OWN_CATEGORY[kind]) {
		return plural;
	}
	return `${plural} for ${words?.topic ?? category.name}`;
}

/** The heading: "Best AI agent tools"; no "best" of a handful. */
export function categoryLandingTitle(
	data: CategoryOfKind & { count: number }
): string {
	const noun = categoryNoun(data.kind, data.category);
	return isCategoryLandingIndexable(data.count)
		? `Best ${noun}`
		: capitalised(noun);
}

/** Whether the order of the page really is the order by GitHub stars. */
export function isRankedByStars(data: CategoryLandingData): boolean {
	return (data.facts?.topStars.length ?? 0) > 0;
}

/** The title for search engines: with how many are ranked, and by what. */
export function categorySearchTitle(data: CategoryLandingData): string {
	const title = categoryLandingTitle(data);
	const shown = data.items.length;
	if (!isCategoryLandingIndexable(data.count) || shown === 0) {
		return title;
	}
	return isRankedByStars(data) && (data.facts?.withStars ?? 0) >= shown
		? `${title}: top ${shown} by GitHub stars`
		: `${title}: ${shown} compared`;
}

/** The order of the page, as the API sorts it. Shown on the page. */
export function rankingRule(data: CategoryLandingData): string {
	if (!isRankedByStars(data)) {
		return "Ordered by visits on Update Night, then by the date they were added.";
	}
	const last =
		data.category.slug === "learning"
			? "Entries without a public GitHub repository or without an update in the last year come last."
			: "Entries without a public GitHub repository or without an update in the last year, and lists of links, come last.";
	return `Ranked by GitHub stars. ${last} Sponsors do not move up.`;
}

function topNames(data: CategoryLandingData): string {
	return joinNames(
		(data.facts?.topStars ?? []).map(
			(item) => `${item.name} (${numberText(item.stars)})`
		)
	);
}

/**
 * The intro of a category landing: how many, what they cost, the ones with
 * the most stars and the date.
 */
export function buildCategoryIntro(data: CategoryLandingData): string {
	const labels = LANDING_LABELS[data.kind];
	if (data.count === 0) {
		return `Update Night lists no published ${labels.plural} in ${data.category.name} yet.`;
	}
	const noun =
		data.count === 1
			? `${labels.singular} in ${data.category.name}`
			: categoryNoun(data.kind, data.category);
	const facts = data.facts;
	const pricing = facts ? pricingSummary(facts) : "";
	const names = topNames(data);
	return sentences(
		`${numberText(data.count)} ${noun}${pricing ? `: ${pricing}` : ""}.`,
		names
			? `Most GitHub stars, with an update in the last year: ${names}.`
			: "",
		names || data.newest.length === 0
			? ""
			: `Newest: ${joinNames(data.newest.map((item) => item.name))}.`,
		updatedSentence(facts?.updatedAt ?? null)
	);
}

export interface Answer {
	answer: string;
	question: string;
}

/** Questions the facts of the category answer; none without facts. */
export function categoryAnswers(data: CategoryLandingData): Answer[] {
	const facts = data.facts;
	if (!(facts && isCategoryLandingIndexable(data.count))) {
		return [];
	}
	const noun = categoryNoun(data.kind, data.category);
	const total = numberText(data.count);
	const answers: Answer[] = [];
	const names = topNames(data);
	if (names) {
		answers.push({
			question: `Which ${noun} have the most GitHub stars?`,
			answer: `${names}, of those with an update in the last year.`,
		});
	}
	const pricing = pricingSummary(facts);
	if (pricing) {
		const unstated =
			data.count - facts.free - facts.freemium - facts.openSource - facts.paid;
		answers.push({
			question: `How many ${noun} are free or open source?`,
			answer: sentences(
				`Of the ${total} on Update Night: ${pricing}.`,
				unstated > 0
					? `The listings of ${numberText(unstated)} do not state a price.`
					: ""
			),
		});
	}
	if (facts.updatedLastMonth > 0) {
		answers.push({
			question: `How many ${noun} are still worked on?`,
			answer: `${numberText(facts.updatedLastMonth)} of ${total} had a change in their GitHub repository in the last 30 days.`,
		});
	}
	if (data.newest.length > 0) {
		answers.push({
			question: `What are the newest ${noun} here?`,
			answer: `${joinNames(data.newest.map((item) => item.name))}.`,
		});
	}
	answers.push({
		question: "How are they ranked?",
		answer: rankingRule(data),
	});
	return answers;
}

/** schema.org FAQPage of answers the page shows word for word. */
export function answersJsonLd(answers: readonly Answer[]) {
	return {
		"@context": "https://schema.org",
		"@type": "FAQPage",
		mainEntity: answers.map(({ answer, question }) => ({
			"@type": "Question",
			name: question,
			acceptedAnswer: { "@type": "Answer", text: answer },
		})),
	};
}

/** Metadata of a category landing; noindex while it is thin. */
export function categoryLandingMetadata(data: CategoryLandingData): Metadata {
	return buildMetadata({
		title: categorySearchTitle(data),
		description: buildCategoryIntro(data),
		path: categoryLandingPath(data.kind, data.category.slug),
		noindex: !data.indexable,
	});
}

/** ItemList and BreadcrumbList of a category landing. */
export function categoryLandingJsonLd(data: CategoryLandingData) {
	const path = categoryLandingPath(data.kind, data.category.slug);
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
			{
				name: LANDING_LABELS[data.kind].list,
				path: kindListingPath(data.kind),
			},
			{ name: data.category.name, path },
		]),
	] as const;
}
