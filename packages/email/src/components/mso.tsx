import { type CSSProperties, createElement, type ReactNode } from "react";
import { FONT_STAND_INS } from "../theme.ts";

// What classic Outlook for Windows needs on top of the shared look. It draws
// mail with Word, which reads no max-width, no padding outside a table cell
// and no margin on a table. Everything here is in conditional comments, so
// every other mail app skips it.

/** Inline styles plus the two properties of Word that our mail uses. */
export type MailStyle = CSSProperties & {
	/** Keeps the inbox preview line out of the mail itself. */
	msoHide?: "all";
	/** The padding Word gives a cell in place of its own. */
	msoPaddingAlt?: string;
};

/**
 * React writes no comments, so a comment travels as the raw content of this
 * element. `renderHtml` takes the element out and leaves the comment, which
 * lets a comment hold half of a table.
 */
const CARRIER = "mso-only";
const CARRIER_RE = /<\/?mso-only>/g;

/** The mail without the elements that carried its comments. */
export function unwrapComments(html: string): string {
	return html.replace(CARRIER_RE, "");
}

function comment(html: string): ReactNode {
	return createElement(CARRIER, {
		// biome-ignore lint/security/noDangerouslySetInnerHtml: fixed markup of this package, never the words of a mail
		dangerouslySetInnerHTML: { __html: html },
	});
}

/** Markup that only Word reads. Never pass it words that came from a person. */
export function Mso({ html }: { html: string }) {
	return comment(`<!--[if mso]>${html}<![endif]-->`);
}

/** Parts that every mail app shows except Word. */
export function NotMso({ children }: { children: ReactNode }) {
	return (
		<>
			{comment("<!--[if !mso]><!-->")}
			{children}
			{comment("<!--<![endif]-->")}
		</>
	);
}

/**
 * The room above or below a table in Word, which reads no margin there: a
 * line of 1px that has the rest of the room as its own margin.
 */
export function MsoSpace({
	px,
	side,
}: {
	px: number;
	side: "above" | "below";
}) {
	if (px <= 0) {
		return null;
	}
	const margin = side === "above" ? `${px - 1}px 0 0` : `0 0 ${px - 1}px`;
	return (
		<Mso
			html={`<p style="margin:${margin};font-size:1px;mso-line-height-rule:exactly;line-height:1px">&nbsp;</p>`}
		/>
	);
}

/** Opens a table with a fixed width and its first cell, for use in `Mso`. */
export function msoTableOpen(width: number | "100%", cell = ""): string {
	return `<table role="presentation" align="center" border="0" cellpadding="0" cellspacing="0" width="${width}"><tr><td${cell}>`;
}

/** Closes what `msoTableOpen` opened. */
export const MSO_TABLE_CLOSE = "</td></tr></table>";

/** On <html>, so Word knows the o: names in `MsoHead`. */
export const MSO_NAMESPACE = {
	"xmlns:o": "urn:schemas-microsoft-com:office:office",
};

const FONT_RULES = Object.entries(FONT_STAND_INS)
	.map(
		([font, standIn]) =>
			`@font-face{font-family:"${font}";mso-font-alt:"${standIn}";}`
	)
	.join("");

/**
 * The head part for Word: pictures keep their size on a screen at 120 dpi,
 * tables get no gaps beside them, a line is as high as it says, and a font
 * that is not installed has a stand-in instead of Times New Roman.
 */
export function MsoHead() {
	return (
		<Mso
			html={`<xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><style type="text/css">table,td{border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;}p,h1,td,a{mso-line-height-rule:exactly;}${FONT_RULES}</style>`}
		/>
	);
}
