import { UPDATE_NIGHT_MARK_PATHS } from "../../components/share/badge-svg";
import { type BadgeTheme, escapeHtml } from "./embed";
import { hueForName } from "./hue";

/**
 * The embed card as one HTML document, for `/embed/[kind]/[slug]`. It is the
 * design's EmbedCard (src/components/share/embed-card.tsx) with its classes
 * written out as one style block, because the iframe page is served on its
 * own: no app shell, no app stylesheet, no script, a transparent body.
 *
 * Every value from the database goes through escapeHtml; the logo must
 * already be an https address and the link an address on this site.
 */
export interface EmbedHtmlEntry {
	href: string;
	kindLabel: string;
	logo?: string;
	name: string;
	tagline?: string;
}

/**
 * Policy of the embed response: nothing may load but https images and the
 * inline style, no script, no form, and any site may frame it. The only
 * place in the app where frame-ancestors is open.
 */
export const EMBED_CONTENT_SECURITY_POLICY = [
	"default-src 'none'",
	"img-src https: data:",
	"style-src 'unsafe-inline'",
	"base-uri 'none'",
	"form-action 'none'",
	"frame-ancestors *",
].join("; ");

const NEWLINES = /\n/g;

const STYLE = `
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:transparent}
body{font-family:var(--font-geist-sans),ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
.c{--notch:7px;--stub:40px;display:flex;flex-direction:column;height:168px;width:100%;max-width:400px;min-width:280px;overflow:hidden;border-radius:18px;text-decoration:none;outline:none;
mask:radial-gradient(circle var(--notch) at 0 calc(100% - var(--stub)),transparent 98%,#000) left/51% 100% no-repeat,radial-gradient(circle var(--notch) at 100% calc(100% - var(--stub)),transparent 98%,#000) right/51% 100% no-repeat;
-webkit-mask:radial-gradient(circle var(--notch) at 0 calc(100% - var(--stub)),transparent 98%,#000) left/51% 100% no-repeat,radial-gradient(circle var(--notch) at 100% calc(100% - var(--stub)),transparent 98%,#000) right/51% 100% no-repeat}
.l{background:#fff;color:oklch(0.2 0.02 270);box-shadow:inset 0 0 0 1px rgb(0 0 0/0.1)}
.d{background:oklch(0.2 0.02 270);color:#fff;box-shadow:inset 0 0 0 1px rgb(255 255 255/0.1)}
.c:focus-visible{box-shadow:inset 0 0 0 2px currentColor}
.t{display:flex;flex:1;min-height:0;align-items:flex-start;gap:14px;padding:16px 16px 0}
.g{width:56px;height:56px;flex-shrink:0;border-radius:14px;object-fit:cover}
.m{display:grid;place-items:center;width:56px;height:56px;flex-shrink:0;border-radius:14px;font-weight:700;font-size:24px}
.x{min-width:0;flex:1}
.k{margin:0;font-weight:500;font-size:10.5px;text-transform:uppercase;letter-spacing:0.12em}
.l .k{color:rgb(0 0 0/0.45)}.d .k{color:rgb(255 255 255/0.45)}
.n{margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;font-size:17px;line-height:1.25;letter-spacing:-0.025em}
.p{margin:4px 0 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:13px;line-height:1.375}
.l .p{color:rgb(0 0 0/0.6)}.d .p{color:rgb(255 255 255/0.65)}
.s{display:flex;height:40px;flex-shrink:0;align-items:center;gap:8px;padding:0 16px;font-size:12.5px;border-top:1px dashed}
.l .s{border-color:rgb(0 0 0/0.15);color:rgb(0 0 0/0.6)}.d .s{border-color:rgb(255 255 255/0.15);color:rgb(255 255 255/0.7)}
.u{display:grid;place-items:center;width:20px;height:20px;border-radius:6px}
.l .u{background:oklch(0.2 0.04 270);color:#fff}.d .u{background:#fff;color:oklch(0.2 0.02 270)}
.u svg{width:12px;height:12px}
.b{font-weight:600}.l .b,.l .v{color:#000}.d .b,.d .v{color:#fff}
.v{margin-left:auto;display:inline-flex;align-items:center;gap:2px;font-weight:500;transition:transform .2s}
.v svg{width:14px;height:14px;transition:transform .2s}
.c:hover .v{transform:translateX(2px)}.c:hover .v svg{transform:translateY(-2px)}
@media (prefers-reduced-motion:reduce){.v,.v svg{transition:none}}
`
	.replace(NEWLINES, "")
	.trim();

const MARK = `<svg aria-hidden="true" fill="currentColor" viewBox="0 0 649 1024"><path d="${UPDATE_NIGHT_MARK_PATHS[0]}"/><path d="${UPDATE_NIGHT_MARK_PATHS[1]}"/></svg>`;
// lucide ArrowUpRight (ISC).
const ARROW =
	'<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>';

function monogram(name: string, dark: boolean): string {
	const hue = hueForName(name);
	const background = dark
		? `oklch(0.34 0.08 ${hue})`
		: `oklch(0.94 0.05 ${hue})`;
	const color = dark ? `oklch(0.9 0.12 ${hue})` : `oklch(0.42 0.14 ${hue})`;
	const letter = escapeHtml(name.trim().charAt(0).toUpperCase());
	return `<span aria-hidden="true" class="m" style="background:${background};color:${color}">${letter}</span>`;
}

export function renderEmbedHtml(
	entry: EmbedHtmlEntry,
	theme: BadgeTheme = "light"
): string {
	const dark = theme === "dark";
	const name = escapeHtml(entry.name);
	const picture = entry.logo
		? `<img alt="" class="g" height="56" width="56" src="${escapeHtml(entry.logo)}" referrerpolicy="no-referrer">`
		: monogram(entry.name, dark);
	const tagline = entry.tagline
		? `<p class="p">${escapeHtml(entry.tagline)}</p>`
		: "";
	return [
		"<!doctype html>",
		'<html lang="en"><head><meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width,initial-scale=1">',
		'<meta name="robots" content="noindex">',
		`<title>${name} on Update Night</title>`,
		`<style>${STYLE}</style></head>`,
		"<body>",
		`<a class="c ${dark ? "d" : "l"}" href="${escapeHtml(entry.href)}" target="_blank" rel="noopener">`,
		`<div class="t">${picture}<div class="x">`,
		`<p class="k">${escapeHtml(entry.kindLabel)}</p>`,
		`<p class="n">${name}</p>`,
		tagline,
		"</div></div>",
		`<div class="s"><span class="u">${MARK}</span>`,
		'<span>Found on <span class="b">Update Night</span></span>',
		`<span class="v">View${ARROW}</span></div>`,
		"</a></body></html>",
	].join("");
}
