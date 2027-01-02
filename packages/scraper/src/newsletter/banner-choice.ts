/**
 * What the banner of an issue shows, chosen from the stored issue alone:
 * its day, its top story, which pictures to try in which order, and where
 * the logos of its tools may be. Nothing here reads the network or the
 * database; banner.ts loads what is named here and has it drawn.
 */
import type {
	IssueContent,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { githubRepoOf } from "../bulk/content.ts";
import { cleanText, joinWords } from "./select-text.ts";
import { httpsImage } from "./select-urls.ts";

/** The kinds with a banner. A For You issue is another one for each member. */
export type BannerKind = Exclude<NewsletterKind, "for-you">;

/** Logos asked for; the banner shows the first five that are of use. */
export const MAX_LOGO_TRIES = 10;
/** Only the top of an issue may put a picture beside the one of its lead. */
const SECOND_STORIES = 3;
const SECOND_TOOLS = 3;
/** Tools named in the words for readers who do not see the picture. */
const ALT_TOOLS = 3;
const AVATAR_SIZE = 160;
const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
const GITHUB_CARD_RE =
	/^https:\/\/opengraph\.githubassets\.com\/[^/]+\/([\w.-]+)\/[\w.-]+/;
/**
 * Covers that are no picture of the tool itself: the first image of a readme
 * can be anything, and GitHub draws the same white card for every repository.
 */
const OTHER_COVER_RE = /-(?:card|readme)\.\w+(?:[?#]|$)/;
const END_MARK_RE = /[.!?…]$/;

const LABELS: Record<BannerKind, string> = {
	weekly: "Weekly digest",
	daily: "Daily digest",
};

const BANNER_DATE = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "long",
	timeZone: "UTC",
	year: "numeric",
});

export interface BannerIssue {
	content: IssueContent;
	kind: BannerKind;
	periodKey: string;
}

export interface BannerChoice {
	alt: string;
	date: string;
	headline: string;
	label: string;
	/** The picture of the top story: the only one that may be shown large. */
	lead?: string;
	/** For each of the top tools, the addresses of its logo, best first. */
	logos: { from: string[]; name: string }[];
	/** Pictures of the next stories and the top tools, for the small one. */
	seconds: string[];
	/** The number of the day or the week since 1970. */
	turn: number;
}

export function hasBanner(kind: NewsletterKind): kind is BannerKind {
	return kind !== "for-you";
}

/** The picture of an account on GitHub. */
export function githubAvatar(owner: string): string {
	return `https://github.com/${encodeURIComponent(owner)}.png?size=${AVATAR_SIZE}`;
}

/** The picture of the owner of the repository behind an address. */
function ownerAvatar(url: string): string | undefined {
	const owner = githubRepoOf(url)?.owner ?? GITHUB_CARD_RE.exec(url)?.[1];
	return owner ? githubAvatar(owner) : undefined;
}

/** A tool and a story in turn, each from the top of the issue. */
function secondPictures(content: IssueContent): string[] {
	const stories = content.news.slice(1, SECOND_STORIES);
	const found = new Set<string>();
	for (let index = 0; index < SECOND_TOOLS; index++) {
		const cover = httpsImage(content.tools[index]?.image);
		const ofTool =
			cover && !OTHER_COVER_RE.test(cover) && !GITHUB_CARD_RE.test(cover);
		for (const url of [
			ofTool ? cover : undefined,
			httpsImage(stories[index]?.image),
		]) {
			if (url) {
				found.add(url);
			}
		}
	}
	return [...found];
}

function logosOf(
	content: IssueContent,
	known: ReadonlyMap<string, string[]>
): BannerChoice["logos"] {
	const tools = content.tools.map((tool) => ({
		from: [...(known.get(tool.entryId) ?? []), ownerAvatar(tool.image ?? "")],
		name: cleanText(tool.name),
	}));
	const trending = content.trending.map((pick) => ({
		from: [ownerAvatar(pick.url)],
		name: cleanText(pick.name),
	}));
	return [...tools, ...trending]
		.map(({ from, name }) => ({
			from: [...new Set(from.map(httpsImage).filter((url) => url !== null))],
			name,
		}))
		.filter(({ from }) => from.length > 0)
		.slice(0, MAX_LOGO_TRIES);
}

function altOf(
	issue: BannerIssue,
	words: Pick<BannerChoice, "date" | "headline" | "label">
): string {
	const end = END_MARK_RE.test(words.headline) ? "" : ".";
	const said = `${words.label}, ${words.date}. Top story: ${words.headline}${end}`;
	// The picks of a daily issue are for members; its page says no names.
	const tools =
		issue.kind === "weekly"
			? issue.content.tools
					.slice(0, ALT_TOOLS)
					.map((tool) => cleanText(tool.name))
					.filter(Boolean)
			: [];
	return tools.length > 0 ? `${said} Top tools: ${joinWords(tools)}.` : said;
}

/** `known` holds the addresses of the logo of an entry by its id. */
export function bannerChoice(
	issue: BannerIssue,
	known: ReadonlyMap<string, string[]> = new Map()
): BannerChoice {
	const { content, kind, periodKey } = issue;
	const day = Date.parse(`${periodKey}T00:00:00Z`);
	if (Number.isNaN(day)) {
		throw new Error(`The period key "${periodKey}" is not a day`);
	}
	const days = Math.floor(day / DAY_MS);
	const words = {
		date: BANNER_DATE.format(new Date(day)),
		headline: cleanText(content.news[0]?.title) || cleanText(content.subject),
		label: LABELS[kind],
	};
	return {
		...words,
		alt: altOf(issue, words),
		lead: httpsImage(content.news[0]?.image) ?? undefined,
		logos: logosOf(content, known),
		seconds: secondPictures(content),
		turn: kind === "weekly" ? Math.floor(days / WEEK_DAYS) : days,
	};
}
