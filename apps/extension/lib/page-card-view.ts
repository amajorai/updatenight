// The "On Update Night" card drawn in a page that is listed in the
// directory. Like the save toast it lives in a shadow root, uses the site's
// tokens and Geist, and follows the system light or dark mode. After a few
// seconds it folds into a small pill; closing it hides it for that entry for
// 30 days.

import { getCatalogEntryUrl } from "./catalog";
import { iconSvg } from "./icons";
import { PAGE_CARD_SAVE, type PageCardEntry } from "./page-card";
import { DISMISS_DAYS, dismissCard } from "./settings";

const HOST_ID = "un-page-card-host";
const FONT_FAMILY = "UN Geist";
const FOLD_AFTER_MS = 9000;

const KIND_LABEL: Record<string, string> = { tool: "Tool", skill: "Skill", mcp: "MCP server" };

const STYLE = `
:host { all: initial; }
.card, .pill {
  --foreground: oklch(0.145 0 0);
  --popover: oklch(1 0 0);
  --primary: oklch(0.205 0 0);
  --primary-foreground: oklch(0.985 0 0);
  --muted: oklch(0.97 0 0);
  --muted-foreground: oklch(0.556 0 0);
  --border: oklch(0.922 0 0);
  --ring: oklch(0.708 0 0);
  --fill: color-mix(in oklch, var(--foreground) 5%, transparent);
  --fill-strong: color-mix(in oklch, var(--foreground) 9%, transparent);
  box-sizing: border-box;
  background: var(--popover);
  color: var(--foreground);
  font-family: "${FONT_FAMILY}", "Geist", ui-sans-serif, system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
  border: 1px solid var(--border);
  box-shadow: 0 10px 30px -6px rgb(0 0 0 / 0.18), 0 2px 6px rgb(0 0 0 / 0.08);
  text-align: left;
}
@media (prefers-color-scheme: dark) {
  .card, .pill {
    --foreground: oklch(0.985 0 0);
    --popover: oklch(0.205 0 0);
    --primary: oklch(0.922 0 0);
    --primary-foreground: oklch(0.205 0 0);
    --muted: oklch(0.269 0 0);
    --muted-foreground: oklch(0.708 0 0);
    --border: oklch(1 0 0 / 10%);
    --ring: oklch(0.556 0 0);
    --fill: color-mix(in oklch, var(--foreground) 7%, transparent);
    --fill-strong: color-mix(in oklch, var(--foreground) 12%, transparent);
    box-shadow: 0 10px 30px -6px rgb(0 0 0 / 0.6), 0 2px 6px rgb(0 0 0 / 0.4);
  }
}
* { box-sizing: border-box; margin: 0; padding: 0; }
.card {
  width: 320px; max-width: calc(100vw - 24px);
  display: grid; grid-template-columns: 40px 1fr 28px; gap: 2px 12px;
  padding: 12px 10px 12px 12px; border-radius: 16px;
  font-size: 13px; line-height: 1.4;
  animation: rise 0.18s ease-out;
}
@keyframes rise { from { opacity: 0; transform: translateY(6px); } }
@media (prefers-reduced-motion: reduce) { .card { animation: none; } }
.logo {
  grid-row: 1 / span 3; width: 40px; height: 40px; border-radius: 10px;
  display: grid; place-items: center; overflow: hidden;
  background: var(--fill-strong); color: var(--foreground);
  font-weight: 600; font-size: 16px;
}
.logo img { width: 24px; height: 24px; object-fit: contain; display: block; }
.eyebrow { font-size: 11px; font-weight: 500; color: var(--muted-foreground); align-self: center; }
.name { font-weight: 600; font-size: 14px; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; grid-column: 2 / span 2; }
.kind { font-weight: 400; color: var(--muted-foreground); font-size: 12px; margin-left: 6px; }
.tagline {
  grid-column: 2 / span 2; color: var(--muted-foreground); font-size: 12px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.actions { grid-column: 2 / span 2; display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
.btn {
  display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 12px;
  border: none; border-radius: 999px; font: inherit; font-size: 12.5px; font-weight: 500;
  cursor: pointer; white-space: nowrap; text-decoration: none;
}
.btn.primary { background: var(--primary); color: var(--primary-foreground); }
.btn.secondary { background: var(--fill-strong); color: var(--foreground); }
.btn:hover { opacity: 0.88; }
.btn[disabled] { opacity: 0.6; cursor: default; }
.close {
  grid-column: 3; grid-row: 1; width: 28px; height: 28px; display: grid; place-items: center;
  border: none; border-radius: 999px; background: none; color: var(--muted-foreground); cursor: pointer;
}
.close:hover { background: var(--fill); color: var(--foreground); }
.pill {
  display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px 0 6px;
  border-radius: 999px; font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer;
}
.pill .dot {
  width: 22px; height: 22px; border-radius: 999px; display: grid; place-items: center;
  background: var(--primary); color: var(--primary-foreground); font-size: 11px; font-weight: 600;
}
.pill:hover { background: color-mix(in oklch, var(--popover) 92%, var(--foreground)); }
button:focus-visible, a:focus-visible { outline: 2px solid color-mix(in oklch, var(--ring) 70%, transparent); outline-offset: 2px; }
svg { flex-shrink: 0; }
`;

let fontRequested = false;
let foldTimer: ReturnType<typeof setTimeout> | null = null;

function ensureFont() {
	if (fontRequested) return;
	fontRequested = true;
	try {
		const url = browser.runtime.getURL("/fonts/Geist-Variable.woff2");
		const face = new FontFace(FONT_FAMILY, `url("${url}") format("woff2")`, { weight: "100 900" });
		document.fonts.add(face);
		void face.load().catch(() => undefined);
	} catch {}
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

function initialOf(name: string): string {
	return name.trim().charAt(0).toUpperCase() || "U";
}

export interface PageCardOptions {
	/** The page's own icon, shown as the entry's logo. */
	favicon: string | null;
	/** Start folded (the person closed it once before, or came back to it). */
	folded?: boolean;
}

export function removePageCard() {
	if (foldTimer) clearTimeout(foldTimer);
	document.getElementById(HOST_ID)?.remove();
}

/** Draws the card, or the folded pill. Returns false when the entry has no page to open. */
export function showPageCard(entry: PageCardEntry, options: PageCardOptions): boolean {
	const entryUrl = getCatalogEntryUrl(entry.kind, entry.slug);
	if (!entryUrl) return false;
	removePageCard();
	ensureFont();

	const host = document.createElement("div");
	host.id = HOST_ID;
	Object.assign(host.style, { position: "fixed", bottom: "16px", right: "16px", zIndex: "2147483646", display: "block" });
	const root = host.attachShadow({ mode: "open" });
	const style = document.createElement("style");
	style.textContent = STYLE;
	root.append(style);
	document.documentElement.append(host);

	const render = (folded: boolean) => {
		for (const node of Array.from(root.childNodes)) if (node !== style) node.remove();
		if (folded) root.append(pill(entry, () => render(false)));
		else root.append(card(entry, entryUrl, options.favicon, () => render(true)));
	};
	render(Boolean(options.folded));
	return true;
}

function pill(entry: PageCardEntry, expand: () => void): HTMLElement {
	const b = el("button", "pill");
	b.type = "button";
	b.setAttribute("aria-label", `${entry.name} is on Update Night. Show details.`);
	b.append(el("span", "dot", "UN"), "On Update Night");
	b.addEventListener("click", expand);
	return b;
}

function card(entry: PageCardEntry, entryUrl: string, favicon: string | null, fold: () => void): HTMLElement {
	const box = el("div", "card");
	box.setAttribute("role", "complementary");
	box.setAttribute("aria-label", "On Update Night");

	const logo = el("span", "logo");
	logo.setAttribute("aria-hidden", "true");
	logo.textContent = initialOf(entry.name);
	if (favicon) {
		const img = el("img");
		img.alt = "";
		img.addEventListener("load", () => logo.replaceChildren(img), { once: true });
		img.src = favicon;
	}

	const eyebrow = el("p", "eyebrow", "On Update Night");
	const close = el("button", "close");
	close.type = "button";
	close.title = `Hide for ${DISMISS_DAYS} days`;
	close.setAttribute("aria-label", `Hide this card for ${DISMISS_DAYS} days`);
	close.insertAdjacentHTML("beforeend", iconSvg("x", 14));
	close.addEventListener("click", () => {
		void dismissCard(entry._id).catch(() => undefined);
		removePageCard();
	});

	const name = el("p", "name", entry.name);
	const kind = KIND_LABEL[entry.kind];
	if (kind) name.append(el("span", "kind", kind));
	const tagline = el("p", "tagline", entry.tagline ?? "");

	const open = el("a", "btn primary");
	open.href = entryUrl;
	open.target = "_blank";
	open.rel = "noopener noreferrer";
	open.append("Open on Update Night");
	open.insertAdjacentHTML("beforeend", iconSvg("arrowUpRight", 14));

	const save = el("button", "btn secondary");
	save.type = "button";
	save.insertAdjacentHTML("beforeend", iconSvg("plus", 14));
	save.append("Save to library");
	save.addEventListener("click", () => {
		save.disabled = true;
		// The background saves the page and shows the toast at the top.
		void browser.runtime.sendMessage({ type: PAGE_CARD_SAVE }).catch(() => undefined);
		fold();
	});

	const actions = el("div", "actions");
	actions.append(open, save);
	box.append(logo, eyebrow, close, name);
	if (entry.tagline) box.append(tagline);
	box.append(actions);

	// Folds by itself unless the pointer or focus is on it.
	let held = false;
	const arm = () => {
		if (foldTimer) clearTimeout(foldTimer);
		foldTimer = setTimeout(() => {
			if (!held) fold();
		}, FOLD_AFTER_MS);
	};
	box.addEventListener("pointerenter", () => {
		held = true;
	});
	box.addEventListener("pointerleave", () => {
		held = false;
		arm();
	});
	box.addEventListener("focusin", () => {
		held = true;
	});
	box.addEventListener("focusout", () => {
		held = false;
		arm();
	});
	arm();
	return box;
}
