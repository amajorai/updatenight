import { plainTextSelectors, render } from "@react-email/components";
import type { ReactElement } from "react";
import { SKIP_IN_TEXT_CLASS } from "./components/layout.tsx";
import { unwrapComments } from "./components/mso.tsx";

/** A mail ready to send: what every `render*` helper returns. */
export interface RenderedEmail {
	html: string;
	subject: string;
	text: string;
}

type PlainTextRenderOptions = Extract<
	NonNullable<Parameters<typeof render>[1]>,
	{ plainText?: true }
>;
type HtmlToTextOptions = NonNullable<
	PlainTextRenderOptions["htmlToTextOptions"]
>;

/**
 * The plain text version: no hidden inbox preview, no logo link, no "button
 * not working" box (the action's URL is already written out next to it),
 * headings as written, and a link's URL once when its text is the URL.
 */
const PLAIN_TEXT_OPTIONS: HtmlToTextOptions = {
	selectors: [
		...plainTextSelectors.filter((rule) => rule.selector !== "a"),
		{ format: "skip", selector: 'div[style*="display:none"]' },
		{ format: "skip", selector: `.${SKIP_IN_TEXT_CLASS}` },
		{ format: "skip", selector: "img" },
		{
			options: { hideLinkHrefIfSameAsText: true, linkBrackets: ["(", ")"] },
			selector: "a",
		},
		{ options: { uppercase: false }, selector: "h1" },
	],
	wordwrap: 78,
};

/**
 * React 19 adds a <link rel="preload"> to the head for every picture. In an
 * email that only adds bytes, and it would load an open pixel before the
 * message is read, so the links are taken out again.
 */
const IMAGE_PRELOAD_RE = /<link rel="preload" as="image"[^>]*\/?>/g;

/**
 * A component that throws does not stop React's server render: it writes
 * a "switched to client rendering" stub instead. An email has no client,
 * so that stub is an error here and nothing broken is sent.
 */
const CLIENT_FALLBACK_RE = /<template data-msg="([^"]*)"/;

/**
 * The HTML of one mail, without preload links and with the comments for
 * Outlook in place, or an error when a part failed. Every mail goes through
 * here: the plain `render` of react-email leaves those comments wrapped.
 */
export async function renderHtml(element: ReactElement): Promise<string> {
	const html = await render(element);
	const failed = html.match(CLIENT_FALLBACK_RE);
	if (failed) {
		throw new Error(
			`The email template failed to render: ${failed[1]?.slice(0, 300)}`
		);
	}
	return unwrapComments(html.replace(IMAGE_PRELOAD_RE, ""));
}

/** The HTML and the plain text version of one mail, with its subject. */
export async function renderEmail(
	subject: string,
	element: ReactElement
): Promise<RenderedEmail> {
	const [html, text] = await Promise.all([
		renderHtml(element),
		render(element, {
			htmlToTextOptions: PLAIN_TEXT_OPTIONS,
			plainText: true,
		}),
	]);
	return { html, subject, text: text.replace(/\n{3,}/g, "\n\n").trim() };
}
