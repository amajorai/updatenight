// What the sender hands to the newsletter templates. Every address is
// absolute, and already carries the click tracking of the sender when there
// is any: the templates never build or rewrite a link.

export interface DigestStory {
	/** "Launch", "Funding" and so on, in words a reader knows. */
	category?: string;
	/** An https picture of the story. A story without one shows no picture. */
	image?: string;
	sourceName: string;
	summary: string;
	title: string;
	url: string;
	whyItMatters?: string;
}

export interface DigestTool {
	image?: string;
	/** "Tool", "MCP server", "Skill", "Library" or "Component". */
	kindLabel: string;
	name: string;
	/** A short fact for the corner of the card, such as "34.7k stars". */
	note?: string;
	tagline: string;
	url: string;
}

export interface DigestSponsor {
	image?: string;
	line: string;
	name: string;
	url: string;
}

export interface DigestLinks {
	/** The tool directory, for the link next to the tools title. Left out, no link. */
	directoryUrl?: string;
	/** The news page, for the link next to the stories title. Left out, no link. */
	newsUrl?: string;
	preferencesUrl: string;
	unsubscribeUrl: string;
	/** The same issue as a page, for mail apps that cut long mails. */
	webUrl: string;
}

export interface DigestUpgrade {
	/** Shown as written, such as "$5 a month". Left out until a price is set. */
	priceLabel?: string;
	url: string;
}

export interface DigestBanner {
	/** What the picture says. Mail apps show it while they block pictures. */
	alt: string;
	height: number;
	src: string;
	width: number;
}

interface DigestBase {
	/** The picture of the issue, above its title. Left out, the title is first. */
	banner?: DigestBanner;
	links: DigestLinks;
	/** A 1 by 1 picture that counts opens. Left out, nothing is counted. */
	pixelUrl?: string;
	/** The postal address that mail law asks for in the footer. */
	postalAddress?: string;
	/** The line a mail app shows after the subject. Left out, the headline. */
	preview?: string;
	/**
	 * The site address without a trailing slash, for the logo and its link.
	 * Left out, the default site address.
	 */
	siteUrl?: string;
	sponsor?: DigestSponsor;
	tools: DigestTool[];
}

export interface WeeklyDigestProps extends DigestBase {
	/** The line on the cover: the week in one sentence. */
	headline: string;
	/** The number of the issue. Left out, the cover says "Weekly" alone. */
	issue?: number;
	/** The big story. Left out in a week with tools and no news. */
	lead?: DigestStory;
	/** "29 Nov to 5 Dec". */
	rangeLabel: string;
	/** The numbered stories after the lead. */
	stories: DigestStory[];
	/** How many stories the week had before the pick, for the cover. */
	storiesRead?: number;
	/** Tools that people talked about this week, as a short list. */
	trending?: DigestTool[];
	/** The offer of the daily edition. Left out for readers who have it. */
	upgrade?: DigestUpgrade;
}

export interface DailyDigestProps extends DigestBase {
	/** "Saturday, 5 December". */
	dateLabel: string;
	/** The daily, or the For You edition, which has the same short form. */
	edition?: "daily" | "forYou";
	/** The line on the cover: the day in one sentence. */
	headline: string;
	stories: DigestStory[];
	/** Tools that people talked about today, as a short list. */
	trending?: DigestTool[];
}
