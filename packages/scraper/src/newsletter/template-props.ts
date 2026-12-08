/**
 * An issue turned into the props of the Designer's digest templates
 * (packages/email/src/templates/newsletter). Every address of a pick goes
 * through `link` here, once per place it appears and in the order the
 * email shows them, so the stored link list of an issue is read from this
 * same walk (collectIssueLinks) and always matches the tracked links.
 */
import type {
	DailyDigestInput,
	WeeklyDigestInput,
} from "@updatenight/email/templates/newsletter/render";
import type {
	IssueContent,
	IssueLinkSection,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { SENDER_LINE } from "./config.ts";
import {
	cleanText,
	formatCount,
	plural,
	pricingLabel,
	shortCount,
} from "./select-text.ts";
import { httpsImage, isGithubUrl, safeUrl } from "./select-urls.ts";

/**
 * The address a link to `url` gets in this email, or null when `url` is
 * not a safe address and its element is left out.
 */
export type LinkFn = (
	url: string,
	label: string,
	section: IssueLinkSection
) => string | null;

/** The addresses of an email that are not picks of the issue. */
export interface PropsLinks {
	openPixelUrl: string | null;
	preferencesUrl: string;
	siteUrl: string;
	unsubscribeUrl: string;
	upgradeUrl: string;
	webViewUrl: string;
}

export type DigestProps =
	| { kind: "weekly"; props: WeeklyDigestInput }
	| { kind: "daily"; props: DailyDigestInput };

type Story = NonNullable<WeeklyDigestInput["lead"]>;
type Tool = WeeklyDigestInput["tools"][number];

/** Labels of the site's sections that the templates link to. */
export const SITE_LINK_LABELS = {
	news: "All the news",
	directory: "The directory",
	upgrade: "Go daily",
	web: "Read on the web",
	topics: "Change topics",
} as const;

/** How the digest cards name each kind of entry. */
const KIND_CARD_LABELS: Record<string, string> = {
	tool: "Tool",
	skill: "Skill",
	mcp: "MCP server",
	"component-library": "Library",
};

const DAY_MS = 86_400_000;
/** A weekly issue covers its own day and the six before it. */
const WEEK_DAYS_BEFORE = 6;
const PERIOD_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const SHORT_DAY = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
});
const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
	weekday: "long",
	timeZone: "UTC",
});
const LONG_DAY = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "long",
	timeZone: "UTC",
});

function periodDay(periodKey: string): Date {
	const match = periodKey.match(PERIOD_KEY_RE);
	if (!match) {
		throw new Error(`The period key "${periodKey}" is not a day`);
	}
	return new Date(
		Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
	);
}

/** "29 Nov to 5 Dec": the days a weekly issue covers. */
export function weekRangeLabel(periodKey: string): string {
	const end = periodDay(periodKey);
	const start = new Date(end.getTime() - WEEK_DAYS_BEFORE * DAY_MS);
	return `${SHORT_DAY.format(start)} to ${SHORT_DAY.format(end)}`;
}

/** "Saturday, 5 December": the day of a daily issue. */
export function dayLabel(periodKey: string): string {
	const day = periodDay(periodKey);
	return `${WEEKDAY.format(day)}, ${LONG_DAY.format(day)}`;
}

/** "1,240 stars this week" for a GitHub repository, else Show HN points. */
export function trendingNote(pick: {
	signal: number;
	url: string;
	videos: number;
}): string {
	const parts: string[] = [];
	if (pick.signal > 0) {
		parts.push(
			isGithubUrl(pick.url)
				? `${formatCount(pick.signal)} stars this week`
				: `${plural(pick.signal, "point", "points")} on Show HN`
		);
	}
	if (pick.videos > 0) {
		parts.push(plural(pick.videos, "video", "videos"));
	}
	return parts.join(", ");
}

/** The corner fact of a tool card: its stars, else its pricing. */
function toolNote(tool: IssueContent["tools"][number]): string | undefined {
	if (tool.stars && tool.stars > 0) {
		return `${shortCount(tool.stars)} stars`;
	}
	return pricingLabel(tool.pricing) ?? undefined;
}

function stories(picks: IssueContent["news"], link: LinkFn): Story[] {
	const found: Story[] = [];
	for (const story of picks) {
		const title = cleanText(story.title);
		const url = link(story.sourceUrl, title, "news");
		if (!url) {
			continue;
		}
		const image = httpsImage(story.image);
		found.push({
			title,
			url,
			sourceName: cleanText(story.sourceName),
			summary: cleanText(story.blurb),
			...(image ? { image } : {}),
		});
	}
	return found;
}

function tools(picks: IssueContent["tools"], link: LinkFn): Tool[] {
	const found: Tool[] = [];
	for (const tool of picks) {
		const name = cleanText(tool.name);
		const url = link(tool.url, name, "tool");
		if (!url) {
			continue;
		}
		const image = httpsImage(tool.image);
		const note = toolNote(tool);
		found.push({
			name,
			url,
			kindLabel: KIND_CARD_LABELS[tool.kind] ?? "Tool",
			tagline: cleanText(tool.blurb || tool.tagline),
			...(note ? { note } : {}),
			...(image ? { image } : {}),
		});
	}
	return found;
}

function trending(content: IssueContent, link: LinkFn): Tool[] {
	const found: Tool[] = [];
	for (const pick of content.trending) {
		const name = cleanText(pick.name);
		const url = link(pick.url, name, "trending");
		if (!url) {
			continue;
		}
		const note = trendingNote(pick);
		found.push({
			name,
			url,
			kindLabel: isGithubUrl(pick.url) ? "GitHub" : "Show HN",
			tagline: cleanText(pick.description),
			...(note ? { note } : {}),
		});
	}
	return found;
}

function sponsor(
	content: IssueContent,
	link: LinkFn
): WeeklyDigestInput["sponsor"] {
	if (!content.sponsor) {
		return;
	}
	const name = cleanText(content.sponsor.name);
	const url = link(content.sponsor.url, name, "sponsor");
	const line = cleanText(content.sponsor.text);
	return url && name && line ? { name, line, url } : undefined;
}

/**
 * One reader's own picks for the "Picked for you" block, as pickForReader
 * (for-you.ts) gives them: picks of the issue's kind, each with why it
 * suits the reader.
 */
export interface ReaderPicks {
	/** What the picks lean on: "From AI agents and what you save." */
	basis?: string;
	stories: (IssueContent["news"][number] & { reason?: string })[];
	tools: (IssueContent["tools"][number] & { reason?: string })[];
}

/** The page where a reader changes the topics behind their picks. */
export function topicsPageUrl(siteUrl: string): string {
	return `${siteUrl}/account/interests`;
}

function withReason<T>(row: T, reason: string | undefined): T {
	const clean = cleanText(reason);
	return clean ? { ...row, reason: clean } : row;
}

function forYouBlock(
	picks: ReaderPicks,
	siteUrl: string,
	link: LinkFn
): WeeklyDigestInput["forYou"] {
	const forYouStories: Story[] = [];
	for (const pick of picks.stories) {
		const [story] = stories([pick], link);
		if (story) {
			forYouStories.push(withReason(story, pick.reason));
		}
	}
	const forYouTools: Tool[] = [];
	for (const pick of picks.tools) {
		const [tool] = tools([pick], link);
		if (tool) {
			forYouTools.push(withReason(tool, pick.reason));
		}
	}
	if (forYouStories.length + forYouTools.length === 0) {
		return;
	}
	const topicsUrl = link(
		topicsPageUrl(siteUrl),
		SITE_LINK_LABELS.topics,
		"site"
	);
	const basis = cleanText(picks.basis);
	return {
		stories: forYouStories,
		tools: forYouTools,
		...(basis ? { basis } : {}),
		...(topicsUrl ? { topicsUrl } : {}),
	};
}

/**
 * Calls `link` for the pick links of the issue in the order the template
 * shows them, then for the site links, and returns the template props.
 * The browser link is in the footer, so it comes last. A reader's own
 * picks come after that: they repeat links of the issue, so the issue's
 * link list is the same for every reader.
 */
export function digestProps(
	issue: {
		content: IssueContent;
		forYou?: ReaderPicks;
		kind: NewsletterKind;
		periodKey: string;
	},
	links: PropsLinks,
	link: LinkFn
): DigestProps {
	const { content, kind } = issue;
	// A story whose outlet link is not safe is left out before any link is
	// made, so the lead and the list are known in the order they are shown.
	const usable = content.news.filter((story) => safeUrl(story.sourceUrl));
	const [lead] = kind === "weekly" ? stories(usable.slice(0, 1), link) : [];
	const rest = lead ? usable.slice(1) : usable;
	// The news link sits next to the title of the numbered list, which a
	// weekly with only a lead story does not show.
	const newsUrl =
		rest.length > 0
			? link(`${links.siteUrl}/news`, SITE_LINK_LABELS.news, "site")
			: null;
	const listed = stories(rest, link);
	const sponsorBlock = sponsor(content, link);
	const toolCards = tools(content.tools, link);
	const directoryUrl =
		toolCards.length > 0
			? link(`${links.siteUrl}/directory`, SITE_LINK_LABELS.directory, "site")
			: null;
	const trendingLines = trending(content, link);
	const upgradeUrl =
		kind === "weekly"
			? link(links.upgradeUrl, SITE_LINK_LABELS.upgrade, "site")
			: null;
	const webUrl = link(links.webViewUrl, SITE_LINK_LABELS.web, "site") ?? "";
	const pixelUrl = links.openPixelUrl ? safeUrl(links.openPixelUrl) : null;
	const forYou = issue.forYou
		? forYouBlock(issue.forYou, links.siteUrl, link)
		: undefined;
	const base = {
		...(forYou ? { forYou } : {}),
		headline: cleanText(content.subject),
		preview: cleanText(content.preheader),
		stories: listed,
		tools: toolCards,
		postalAddress: SENDER_LINE,
		links: {
			webUrl,
			preferencesUrl: safeUrl(links.preferencesUrl) ?? "",
			unsubscribeUrl: safeUrl(links.unsubscribeUrl) ?? "",
			...(newsUrl ? { newsUrl } : {}),
			...(directoryUrl ? { directoryUrl } : {}),
		},
		...(pixelUrl ? { pixelUrl } : {}),
		...(sponsorBlock ? { sponsor: sponsorBlock } : {}),
		...(trendingLines.length > 0 ? { trending: trendingLines } : {}),
	};
	if (kind === "daily") {
		return {
			kind,
			props: { ...base, dateLabel: dayLabel(issue.periodKey) },
		};
	}
	return {
		kind,
		props: {
			...base,
			rangeLabel: weekRangeLabel(issue.periodKey),
			...(lead ? { lead } : {}),
			...(upgradeUrl ? { upgrade: { url: upgradeUrl } } : {}),
		},
	};
}
