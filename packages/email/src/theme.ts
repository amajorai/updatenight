/**
 * The one look of every Update Night mail, from the brand kit
 * (apps/web/public/brand-kit/README.txt): yellow #FFDF70 with ink #181409,
 * Instrument Serif for headlines and the name next to the mark, Geist for
 * everything else. A mail client has no origin, so every link and picture
 * is an absolute address on the site the sender passes in.
 *
 * Light colours are inline on each element, because Gmail keeps only inline
 * styles. They are chosen to survive the colour flip Gmail and Outlook do in
 * dark mode: a white page, ink words, and a mark that sits on its own yellow
 * tile, so nothing turns invisible. Mail apps that follow the reader's theme
 * (Apple Mail, iOS Mail, Outlook for Mac) get real dark colours from the
 * classes in EMAIL_CSS.
 */

/** The product name, written the one way the brand kit allows. */
export const BRAND_NAME = "Update Night";

/** The From line when EMAIL_FROM is not set: the domain the useSend key is scoped to. */
export const DEFAULT_FROM = "Update Night <no-reply@updatenight.com>";

/** Who sends the mail and where, for the last line of every footer. */
export const COMPANY_LINE = "Update Night, A Major Pte. Ltd., Singapore";

/** The black and white mark, served by the web app from the brand kit. */
export function logoUrl(siteUrl: string): string {
	return `${siteUrl}/brand-kit/icon/update-night-icon-black.png`;
}

/** Headlines and the name: the site's serif, then serifs every client has. */
export const SERIF =
	"'Instrument Serif', 'Iowan Old Style', Georgia, 'Times New Roman', serif";

/** Everything else: Geist, then the system sans faces. */
export const SANS =
	"Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** Long links and codes. */
export const MONO =
	"'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/**
 * The Windows font for each web font. Classic Outlook loads no web font, and
 * without a stand-in it takes Times New Roman for all of them.
 */
export const FONT_STAND_INS = {
	Geist: "Segoe UI",
	"Geist Mono": "Consolas",
	"Instrument Serif": "Georgia",
} as const;

/** Loads both faces where the client allows web fonts (Apple Mail, iOS); others use the fallbacks. */
export const FONT_CSS_URL =
	"https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono&family=Instrument+Serif:ital@0;1&display=swap";

/** Light colours, the default every client gets. */
export const light = {
	yellow: "#FFDF70",
	ink: "#181409",
	page: "#FFFFFF",
	heading: "#181409",
	text: "#3A362C",
	muted: "#6B665A",
	faint: "#736D61",
	border: "#E7E4DD",
	surface: "#F5F4F1",
} as const;

/** Dark colours, for clients that honour prefers-color-scheme. */
export const dark = {
	page: "#0C0B09",
	heading: "#F6F3EA",
	text: "#E2DED3",
	muted: "#ABA597",
	faint: "#8A8577",
	border: "#2E2A22",
	surface: "#1B1916",
	night: "#241E0C",
} as const;

export const size = {
	/** The widest a mail gets: Gmail web, Apple Mail and Outlook all show 600 whole. */
	width: 600,
	/** The side space of every part, on a wide screen and on a phone. */
	gutter: 32,
	gutterPhone: 20,
	logo: 32,
} as const;

/** The phone rules apply at and under this width. */
const PHONE_MAX = 480;

/**
 * Dark mode and phone rules. Inline styles carry the light look; these
 * classes switch it where the client reads a <style> block. `!important`
 * beats the inline styles. Gmail on phones reads the phone rules; mail apps
 * that read none of them still get one readable column, because every part
 * is fluid up to 600px.
 */
export const EMAIL_CSS = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
body { margin: 0; padding: 0; -webkit-text-size-adjust: 100%; }
a { text-decoration: none; }
img { border: 0; outline: none; }
.un-dark-only { display: none !important; }
@media (max-width: ${PHONE_MAX}px) {
  .un-pad { padding-left: ${size.gutterPhone}px !important; padding-right: ${size.gutterPhone}px !important; }
  .un-h1 { font-size: 30px !important; line-height: 33px !important; }
  .un-button-row { width: 100% !important; }
  .un-button { display: block !important; text-align: center !important; }
  .un-cover { padding: 22px 20px 26px !important; border-radius: 22px !important; }
  .un-cover-title { font-size: 34px !important; line-height: 35px !important; }
  .un-lead-title { font-size: 28px !important; line-height: 30px !important; }
  .un-story-title { font-size: 21px !important; line-height: 24px !important; }
  .un-num { width: 28px !important; font-size: 24px !important; }
  .un-thumb-cell { width: 92px !important; padding-left: 12px !important; }
  .un-thumb { width: 80px !important; }
  .un-col { max-width: 100% !important; }
  .un-col-gap { padding-right: 0 !important; }
  .un-block { padding: 22px 20px !important; }
  .un-block-title { font-size: 30px !important; line-height: 31px !important; }
}
@media (prefers-color-scheme: dark) {
  .un-body, .un-page { background-color: ${dark.page} !important; }
  .un-h1, .un-name, .un-strong, .un-ink { color: ${dark.heading} !important; }
  .un-text { color: ${dark.text} !important; }
  .un-muted, .un-foot, .un-foot a { color: ${dark.muted} !important; }
  .un-faint { color: ${dark.faint} !important; }
  .un-frame, .un-box { background-color: ${dark.surface} !important; border-color: ${dark.border} !important; }
  .un-box a, .un-link { color: ${light.yellow} !important; }
  .un-rule { border-color: ${dark.border} !important; }
  .un-btn { background-color: ${dark.heading} !important; color: ${dark.page} !important; }
  .un-night { background-color: ${dark.night} !important; }
  .un-flip { background-color: ${light.yellow} !important; }
  .un-flip-text { color: ${light.ink} !important; }
  .un-flip-soft { color: rgba(24, 20, 9, 0.7) !important; }
  .un-flip-btn { background-color: ${light.ink} !important; color: ${light.yellow} !important; }
  .un-light-only { display: none !important; }
  .un-dark-only { display: block !important; }
}
`;
