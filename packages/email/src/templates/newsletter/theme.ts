// The look of the newsletter: a quiet page, one block of brand yellow, serif
// headlines and every story led by its real picture in a soft frame.
//
// Light colours are inline on each element, because Gmail keeps only inline
// styles. Dark colours come from the classes in NEWSLETTER_CSS, which mail
// apps that follow the reader's theme (Apple Mail, iOS Mail, Outlook for Mac)
// apply on top.

export const COLOR = {
	page: "#FFFFFF",
	ink: "#181409",
	muted: "#6F6A5E",
	faint: "#A39E92",
	frame: "#F5F4F1",
	yellow: "#FFDF70",
} as const;

const DARK = {
	page: "#0C0B09",
	ink: "#F6F3EA",
	muted: "#A8A396",
	faint: "#7C776B",
	frame: "#1B1916",
	night: "#241E0C",
} as const;

export const FONT = {
	serif: "'Instrument Serif', Georgia, 'Times New Roman', serif",
	sans: "Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif",
} as const;

export const FONT_SHEET =
	"https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Instrument+Serif&display=swap";

const ASSETS = "https://app.updatenight.com/brand-kit";

export const LOGO = {
	ink: `${ASSETS}/lockup/update-night-lockup-ink.png`,
	white: `${ASSETS}/lockup/update-night-lockup-white.png`,
	yellow: `${ASSETS}/lockup/update-night-lockup-yellow.png`,
	markInk: `${ASSETS}/logo/update-night-mark-ink.png`,
	markWhite: `${ASSETS}/logo/update-night-mark-white.png`,
} as const;

export const WIDTH = 640;

export const NEWSLETTER_CSS = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
body { margin: 0; padding: 0; -webkit-text-size-adjust: 100%; }
a { text-decoration: none; }
img { border: 0; outline: none; }
.un-dark-only { display: none !important; }

@media (max-width: 520px) {
	.un-pad { padding-left: 16px !important; padding-right: 16px !important; }
	.un-cover { padding: 22px 20px 26px !important; border-radius: 24px !important; }
	.un-cover-title { font-size: 38px !important; }
	.un-lead-title { font-size: 31px !important; }
	.un-story-title { font-size: 22px !important; }
	.un-num { width: 30px !important; font-size: 26px !important; }
	.un-thumb-cell { width: 84px !important; padding-left: 12px !important; }
	.un-thumb { width: 74px !important; height: 58px !important; }
	.un-col { display: block !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; }
	.un-cards { margin-top: 0 !important; }
	.un-card { display: block !important; width: 100% !important; box-sizing: border-box !important; margin-top: 12px !important; }
	.un-gap { display: none !important; }
	.un-block { padding: 24px 22px !important; }
	.un-block-title { font-size: 32px !important; }
}

@media (prefers-color-scheme: dark) {
	.un-page { background-color: ${DARK.page} !important; }
	.un-ink { color: ${DARK.ink} !important; }
	.un-muted { color: ${DARK.muted} !important; }
	.un-faint { color: ${DARK.faint} !important; }
	.un-frame { background-color: ${DARK.frame} !important; }
	.un-btn { background-color: ${DARK.ink} !important; color: ${DARK.page} !important; }
	.un-night { background-color: ${DARK.night} !important; }
	.un-flip { background-color: ${COLOR.yellow} !important; }
	.un-flip-text { color: ${COLOR.ink} !important; }
	.un-flip-soft { color: rgba(24, 20, 9, 0.7) !important; }
	.un-flip-btn { background-color: ${COLOR.ink} !important; color: ${COLOR.yellow} !important; }
	.un-light-only { display: none !important; }
	.un-dark-only { display: block !important; }
}
`;
