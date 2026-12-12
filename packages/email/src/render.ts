import { plainTextSelectors, render } from "@react-email/components";
import type { ReactElement } from "react";
import { SKIP_IN_TEXT_CLASS } from "./components/layout.tsx";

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

/** The HTML and the plain text version of one mail, with its subject. */
export async function renderEmail(
	subject: string,
	element: ReactElement
): Promise<RenderedEmail> {
	const [html, text] = await Promise.all([
		render(element),
		render(element, {
			htmlToTextOptions: PLAIN_TEXT_OPTIONS,
			plainText: true,
		}),
	]);
	return { html, subject, text: text.replace(/\n{3,}/g, "\n\n").trim() };
}
