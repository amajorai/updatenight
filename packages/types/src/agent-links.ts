/**
 * The names in an answer of the agent as links to their pages. The model is
 * asked to write the links itself and forgets some, so they are filled in
 * from what the lookups of the conversation returned. Only such a name is
 * linked, and a name that two pages share is left as text.
 */

import { keptPieces } from "./agent-links-kept.ts";

/** The data part with the names an answer took from no lookup step. */
export const NAME_LINKS_PART = "data-name-links";

export interface NamedLink {
	href: string;
	name: string;
	/** An everyday word, such as a component called Button. */
	plain?: boolean;
	/** The lower one wins when two pages have the same name. */
	rank: number;
}

const OPENED = 0;
const ENTRY = 1;
const OTHER = 2;
const COMPONENT = 3;

const MAX_DEPTH = 5;
const MAX_NAME = 160;
const MAX_LINKS = 400;
const MIN_TITLE_WORDS = 3;

const COMPONENT_PATH = /^\/libraries\/[^/]+\/[^/]+$/;
const ENTRY_PATH = /^\/(?:tools|skills|mcp|libraries)\//;
const SITE_PATH = /^\/(?![/\\])/;
const HANDLE = /^[A-Za-z0-9_-]+$/;
const LINE_BREAK = /[\n\r\u2028\u2029]/;
const SPACES = /\s+/;
const ONE_WORD = /^[\p{L}]+$/u;
const LABEL_STOP = /[\]\n]/g;
const LINK_ADDRESS = /\(([^()\s]+)\)/y;
const EMPHASIS_MARKS = "*_`";

type Fields = Record<string, unknown>;

function isFields(value: unknown): value is Fields {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

const textOf = (value: unknown) =>
	typeof value === "string" ? value.trim() : "";

/** A page of this site or a secure address, safe inside a Markdown link. */
function linkTarget(value: unknown): string | null {
	const href = textOf(value);
	if (SITE_PATH.test(href)) {
		return escapeHref(href);
	}
	if (!URL.canParse(href)) {
		return null;
	}
	const url = new URL(href);
	return url.protocol === "https:" ? escapeHref(url.toString()) : null;
}

const HREF_SPECIAL = /[()<>\s\\]/g;

const escapeHref = (href: string) =>
	href.replace(
		HREF_SPECIAL,
		(sign) => `%${sign.charCodeAt(0).toString(16).padStart(2, "0")}`
	);

function rankOf(href: string, opened: boolean): number {
	if (opened) {
		return OPENED;
	}
	if (COMPONENT_PATH.test(href)) {
		return COMPONENT;
	}
	return ENTRY_PATH.test(href) ? ENTRY : OTHER;
}

function add(links: NamedLink[], name: string, link: Omit<NamedLink, "name">) {
	if (name.length > 1 && name.length <= MAX_NAME && links.length < MAX_LINKS) {
		links.push({ ...link, name });
	}
}

function addPerson(links: NamedLink[], name: string, handle: string) {
	const link = { href: `/people/${encodeURIComponent(handle)}`, rank: OTHER };
	add(links, `@${handle}`, link);
	add(links, name, { ...link, plain: ONE_WORD.test(name) });
}

/** "Ada Example (@ada)" as the name and the handle, each sign read once. */
function authorOf(value: unknown): [name: string, handle: string] | null {
	const text = textOf(value);
	const open = text.lastIndexOf("(@");
	if (open < 0 || !text.endsWith(")")) {
		return null;
	}
	const handle = text.slice(open + 2, -1);
	const name = text.slice(0, open).trimEnd();
	return HANDLE.test(handle) && !LINE_BREAK.test(name) ? [name, handle] : null;
}

function addRecord(links: NamedLink[], record: Fields, opened: boolean) {
	const href = linkTarget(record.path) ?? linkTarget(record.url);
	const name = textOf(record.name);
	const title = textOf(record.title) || textOf(record.excerpt);
	if (href && name) {
		const rank = rankOf(href, opened);
		const plain = rank === COMPONENT && ONE_WORD.test(name);
		add(links, name, { href, plain, rank });
		// A repository or a package is mostly called by its last word.
		const short = href.startsWith("/") ? "" : (name.split("/")[1] ?? "");
		add(links, short, { href, plain: ONE_WORD.test(short), rank });
	} else if (href && title.split(SPACES).length >= MIN_TITLE_WORDS) {
		add(links, title, { href, rank: OTHER });
	}
	const author = authorOf(record.author);
	if (author) {
		addPerson(links, author[0], author[1]);
	}
	if (textOf(record.handle)) {
		addPerson(links, textOf(record.displayName), textOf(record.handle));
	}
}

function walk(
	links: NamedLink[],
	value: unknown,
	depth: number,
	opened: boolean
) {
	if (depth > MAX_DEPTH) {
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) {
			walk(links, item, depth + 1, false);
		}
	} else if (isFields(value)) {
		addRecord(links, value, opened);
		for (const [key, field] of Object.entries(value)) {
			walk(links, field, depth + 1, key === "entry");
		}
	}
}

/** Every name with a page in what a lookup returned. */
export function namedLinks(...found: unknown[]): NamedLink[] {
	const links: NamedLink[] = [];
	for (const value of found) {
		walk(links, value, 0, false);
	}
	return links;
}

/** A label without the marks for bold, slanted and code around it. */
function unmarked(label: string): string {
	let from = 0;
	let to = label.length;
	while (from < to && EMPHASIS_MARKS.includes(label.charAt(from))) {
		from += 1;
	}
	while (to > from && EMPHASIS_MARKS.includes(label.charAt(to - 1))) {
		to -= 1;
	}
	return label.slice(from, to);
}

/** Each `[label](address)` of a text. No sign is read more than twice. */
function markdownLinks(text: string): [label: string, address: string][] {
	const found: [string, string][] = [];
	let open = text.indexOf("[");
	while (open >= 0) {
		LABEL_STOP.lastIndex = open + 1;
		const stop = LABEL_STOP.exec(text)?.index ?? -1;
		if (stop < 0) {
			break;
		}
		// A label that does not end in a link ends every "[" inside it too.
		let next = stop + 1;
		LINK_ADDRESS.lastIndex = next;
		const address =
			stop > open + 1 && text.charAt(stop) === "]"
				? LINK_ADDRESS.exec(text)
				: null;
		if (address) {
			found.push([text.slice(open + 1, stop), address[1] ?? ""]);
			next = LINK_ADDRESS.lastIndex;
		}
		open = text.indexOf("[", next);
	}
	return found;
}

/** The names a text already links, such as the result of a task. */
export function writtenLinks(text: string): NamedLink[] {
	const links: NamedLink[] = [];
	for (const [label, address] of markdownLinks(text)) {
		const href = linkTarget(address);
		const name = unmarked(label);
		if (href) {
			const rank = rankOf(href, false);
			add(links, name, { href, plain: ONE_WORD.test(name), rank });
		}
	}
	return links;
}

/** The links of a data part, which may come from a saved chat. */
export function parseNameLinks(value: unknown): NamedLink[] {
	const list = isFields(value) && Array.isArray(value.links) ? value.links : [];
	return list.filter(isFields).flatMap((item) => {
		const href = linkTarget(item.href);
		const name = textOf(item.name);
		return href && name && typeof item.rank === "number"
			? [{ href, name, plain: item.plain === true, rank: item.rank }]
			: [];
	});
}

/** One page per name. Two pages of the same rank for a name cancel out. */
function byName(links: NamedLink[]): Map<string, NamedLink> {
	const best = new Map<string, NamedLink>();
	const shared = new Set<string>();
	for (const link of links) {
		const known = best.get(link.name);
		if (!known || link.rank < known.rank) {
			best.set(link.name, link);
			shared.delete(link.name);
		} else if (link.rank === known.rank && link.href !== known.href) {
			shared.add(link.name);
		}
	}
	for (const name of shared) {
		best.delete(name);
	}
	// "editorcn" also starts a sentence as "Editorcn".
	for (const [name, link] of [...best]) {
		const atStart = name.charAt(0).toUpperCase() + name.slice(1);
		if (!best.has(atStart)) {
			best.set(atStart, link);
		}
	}
	return best;
}

/** The names of `links` that `text` has in it, for the page to link. */
export function namesIn(text: string, links: NamedLink[]): NamedLink[] {
	const lower = text.toLowerCase();
	const kept = new Map<string, NamedLink>();
	for (const link of links) {
		if (lower.includes(link.name.toLowerCase())) {
			kept.set(`${link.name} ${link.href} ${link.rank}`, link);
		}
	}
	return [...kept.values()];
}

const INLINE_CODE = /^`([^`\n]+)`$/;
const LINK_PARTS = /^\[([\s\S]*)\]\(([^)\s]*)/;
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\/]/g;
const ESCAPABLE = /[!-/:-@[-`{-~]/;
const LINE_START = /^[ \t]*(?:(?:[-*+]|\d+\.)[ \t]+|#+[ \t]+)?$/;
const AFTER_LABEL = /^[ \t]*(?::|\||\n|$|[-–—] )/;
const CELL_START = /\|[ \t]*$/;
const STRONG_BEFORE = /(?:\*\*|__)$/;
const STRONG_AFTER = /^:?(?:\*\*|__)/;

/** Whether a plain word is set apart on its line, so it is the name. */
function standsOut(before: string, after: string): boolean {
	return (
		(STRONG_BEFORE.test(before) && STRONG_AFTER.test(after)) ||
		((LINE_START.test(before) || CELL_START.test(before)) &&
			AFTER_LABEL.test(after))
	);
}

/**
 * A label with its brackets escaped. An escape that the text has already is
 * kept as it is, and a backslash at the end is doubled.
 */
function escapeLabel(label: string): string {
	let text = "";
	let at = 0;
	while (at < label.length) {
		const sign = label.charAt(at);
		const next = label.charAt(at + 1);
		if (sign === "\\" && ESCAPABLE.test(next)) {
			text += sign + next;
			at += 2;
		} else {
			const bare =
				sign === "[" || sign === "]" || (sign === "\\" && next === "");
			text += bare ? `\\${sign}` : sign;
			at += 1;
		}
	}
	return text;
}

const linkTo = (label: string, { href }: NamedLink) =>
	`[${escapeLabel(label)}](${href})`;

/**
 * Links the first mention of each name in a Markdown text. `used` holds the
 * pages that are linked already, for an answer in more than one part.
 */
export function linkNames(
	text: string,
	links: NamedLink[],
	used: Set<string> = new Set()
): string {
	const pages = byName(namesIn(text, links));
	if (pages.size === 0) {
		return text;
	}
	// The longest first, so "Vector Atlas" is not linked as "Vector".
	const names = [...pages.keys()]
		.sort((a, b) => b.length - a.length)
		.map((name) => name.replace(REGEX_SPECIAL, "\\$&"));
	const named = new RegExp(
		`(?<![\\p{L}\\p{N}_@/.-])(?:${names.join("|")})(?![\\p{L}\\p{N}_/@]|[.-][\\p{L}\\p{N}])`,
		"gu"
	);

	const inWords = (from: number, to: number) =>
		text.slice(from, to).replace(named, (name, at: number) => {
			const page = pages.get(name);
			const start = from + at;
			if (
				!page ||
				used.has(page.href) ||
				(page.plain &&
					!standsOut(
						text.slice(text.lastIndexOf("\n", start - 1) + 1, start),
						text.slice(start + name.length)
					))
			) {
				return name;
			}
			used.add(page.href);
			return linkTo(name, page);
		});

	const asWritten = (piece: string) => {
		const code = INLINE_CODE.exec(piece)?.[1];
		const page = code ? pages.get(code) : undefined;
		if (page && !page.plain && !used.has(page.href)) {
			used.add(page.href);
			return linkTo(piece, page);
		}
		const [, label = "", href] = LINK_PARTS.exec(piece) ?? [];
		if (href) {
			used.add(href);
			const same = pages.get(unmarked(label));
			if (same) {
				used.add(same.href);
			}
		}
		return piece;
	};

	let linked = "";
	let end = 0;
	for (const [from, to] of keptPieces(text)) {
		linked += inWords(end, from) + asWritten(text.slice(from, to));
		end = to;
	}
	return linked + inWords(end, text.length);
}
