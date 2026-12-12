/**
 * The one look of every Update Night mail, from the brand kit
 * (apps/web/public/brand-kit/README.txt): yellow #FFDF70 with ink #181409,
 * Instrument Serif for headlines and the name next to the mark, Geist for
 * everything else. A mail client has no origin, so every link and picture
 * is an absolute address on the site the sender passes in.
 */

/** The product name, written the one way the brand kit allows. */
export const BRAND_NAME = "Update Night";

/** The From line when EMAIL_FROM is not set: the domain the useSend key is scoped to. */
export const DEFAULT_FROM = "Update Night <no-reply@updatenight.com>";

/** The mark on yellow, served by the web app from the brand kit. */
export function logoUrl(siteUrl: string): string {
	return `${siteUrl}/brand-kit/icon/update-night-icon-yellow.png`;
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

/** Loads both faces where the client allows web fonts (Apple Mail, iOS); others use the fallbacks. */
export const FONT_CSS_URL =
	"https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono&family=Instrument+Serif:ital@0;1&display=swap";

/** Light colours, the default every client gets. */
export const light = {
	yellow: "#FFDF70",
	ink: "#181409",
	page: "#F5F4F1",
	card: "#FFFFFF",
	heading: "#181409",
	text: "#3A362C",
	muted: "#6B665A",
	border: "#E7E4DD",
	surface: "#F8F7F4",
} as const;

/** Dark colours, for clients that honour prefers-color-scheme. */
export const dark = {
	page: "#000000",
	card: "#181409",
	heading: "#FFFFFF",
	text: "#E9E5DA",
	muted: "#B3AD9E",
	border: "#3A3424",
	surface: "#211C10",
} as const;

export const size = {
	width: 560,
	logo: 36,
	radius: "20px",
} as const;

/**
 * Dark mode and phone rules. Inline styles carry the light look; these
 * classes switch it where the client reads a <style> block. `!important`
 * beats the inline styles.
 */
export const RESPONSIVE_CSS = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
@media (max-width: 520px) {
  .un-page { padding: 12px 8px !important; }
  .un-card { padding: 28px 22px !important; border-radius: 16px !important; }
  .un-h1 { font-size: 30px !important; }
  .un-button { display: block !important; text-align: center !important; }
}
@media (prefers-color-scheme: dark) {
  .un-body, .un-page { background-color: ${dark.page} !important; }
  .un-card { background-color: ${dark.card} !important; border-color: ${dark.border} !important; }
  .un-h1, .un-name, .un-strong { color: ${dark.heading} !important; }
  .un-text { color: ${dark.text} !important; }
  .un-muted, .un-foot, .un-foot a { color: ${dark.muted} !important; }
  .un-box { background-color: ${dark.surface} !important; border-color: ${dark.border} !important; }
  .un-box a, .un-link { color: ${light.yellow} !important; }
  .un-rule { border-color: ${dark.border} !important; }
}
`;
