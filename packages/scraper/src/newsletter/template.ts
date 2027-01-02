/**
 * The email of an issue. The look belongs to the Designer's digest
 * templates in packages/email; this file maps an issue onto their props
 * (template-props.ts), renders the HTML with React Email and writes the
 * plain text version (template-text.ts) from the same props.
 *
 * Bump TEMPLATE_VERSION when the words or the look of the email change.
 */
import {
	renderDailyDigest,
	renderWeeklyDigest,
} from "@updatenight/email/templates/newsletter/render";
import type {
	IssueBanner,
	IssueContent,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { safeUrl } from "./select-urls.ts";
import { type DigestProps, digestProps } from "./template-props.ts";
import { digestText } from "./template-text.ts";

export const TEMPLATE_VERSION = "newsletter-2027-01-02.1";

/** Gmail cuts a message whose HTML is longer than about 102 kB. */
export const HTML_BYTE_LIMIT = 100_000;

export interface RenderLinks {
	/** The 1x1 open pixel, or null for a preview and a test email. */
	openPixelUrl: string | null;
	preferencesUrl: string;
	siteUrl: string;
	/** The address a link to `url` gets in this email (tracked, or `url` itself). */
	track: (url: string) => string;
	unsubscribeUrl: string;
	/** The pricing page, for the "get the daily" line of the weekly issue. */
	upgradeUrl: string;
	/** The issue in the web archive; blank for For You, which has no page. */
	webViewUrl: string;
}

export interface RenderedIssue {
	html: string;
	text: string;
}

export interface RenderableIssue {
	/** The picture on top. An issue without one starts with its title. */
	banner?: IssueBanner;
	content: IssueContent;
	kind: NewsletterKind;
	periodKey: string;
}

/**
 * The way out and the site must work in every email: an address that is
 * not https (or this machine's http in development) stops the render.
 */
function assertSystemLinks(links: RenderLinks, kind: NewsletterKind): void {
	const required = {
		preferencesUrl: links.preferencesUrl,
		siteUrl: links.siteUrl,
		unsubscribeUrl: links.unsubscribeUrl,
		...(kind === "for-you" ? {} : { webViewUrl: links.webViewUrl }),
	};
	for (const [name, value] of Object.entries(required)) {
		if (!safeUrl(value)) {
			throw new Error(`The newsletter ${name} is not an https address`);
		}
	}
}

/** The template props of an issue, with each link made by `links.track`. */
export function issueProps(
	issue: RenderableIssue,
	links: RenderLinks
): DigestProps {
	return digestProps(issue, links, (url) => {
		const safe = safeUrl(url);
		return safe ? links.track(safe) : null;
	});
}

function renderHtml(digest: DigestProps): Promise<string> {
	return digest.kind === "weekly"
		? renderWeeklyDigest(digest.props)
		: renderDailyDigest(digest.props);
}

/** The HTML and the plain text of one email of an issue. */
export async function renderIssue(
	issue: RenderableIssue,
	links: RenderLinks
): Promise<RenderedIssue> {
	assertSystemLinks(links, issue.kind);
	const digest = issueProps(issue, links);
	const html = await renderHtml(digest);
	return { html, text: digestText(digest) };
}
