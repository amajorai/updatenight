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

interface DigestBase {
	links: DigestLinks;
	/** A 1 by 1 picture that counts opens. Left out, nothing is counted. */
	pixelUrl?: string;
	/** The postal address that mail law asks for in the footer. */
	postalAddress?: string;
	sponsor?: DigestSponsor;
	tools: DigestTool[];
}

export interface WeeklyDigestProps extends DigestBase {
	/** The line on the cover: the week in one sentence. */
	headline: string;
	issue: number;
	lead: DigestStory;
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
	/** The line on the cover: the day in one sentence. */
	headline: string;
	stories: DigestStory[];
}
