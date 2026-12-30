/**
 * The words of a post for another network: no Markdown, at most the
 * network's limit, and always a link back to the post at the end.
 */

const LINE_BREAK = /\r\n?|\n/;
const QUOTE = /^\s{0,3}>\s?/;
const BULLET = /^\s{0,3}[-*]\s+/;
const BLANK_LINES = /\n{3,}/g;
// An escape, a [label](link) or [@mention](user://handle), a bare address, then
// bold, strike and the two italics: the marks the composer writes
// (apps/web/src/lib/post-markdown.ts, post-mention.ts).
const INLINE =
	/\\([!-/:-@[-`{-~])|\[([^\]\n]*)\]\((https?:\/\/[^\s)]+|user:\/\/[\w-]+)\)|https?:\/\/[^\s<>]+|\*\*(?=\S)((?:\\.|[^\\])*?[^\s\\])\*\*|~~(?=\S)((?:\\.|[^\\])*?[^\s\\])~~|\*(?=[^\s*])((?:\\.|[^\\])*?[^\s*\\])\*|(?<![\p{L}\p{N}_])_(?=[^\s_])((?:\\.|[^\\])*?[^\s_\\])_(?![\p{L}\p{N}_])/gu;
const MENTION_SCHEME = "user://";
const URL_TAIL = /[.,;:!?)\]*_~'"]+$/;
const LINKS = /https?:\/\/[^\s<>]+/g;
const SPACE = /^\s+$/;
const ELLIPSIS = "…";
/** How far back a cut looks for the end of a word. */
const WORD_REACH = 30;

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
const encoder = new TextEncoder();
const bytesOf = (text: string) => encoder.encode(text).byteLength;

function plainInline(source: string): string {
	return source.replace(
		INLINE,
		(match, escaped, label, href, bold, strike, star, under) => {
			if (escaped !== undefined) {
				return escaped;
			}
			if (href !== undefined) {
				const words = plainInline(label).trim();
				if (href.startsWith(MENTION_SCHEME)) {
					return words;
				}
				return !words || words === href ? href : `${words} (${href})`;
			}
			const inner = bold ?? strike ?? star ?? under;
			return inner === undefined ? match : plainInline(inner);
		}
	);
}

/** A post's Markdown as plain words. */
export function plainPostText(markdown: string): string {
	const lines = markdown
		.split(LINE_BREAK)
		.map((line) => line.replace(QUOTE, "").replace(BULLET, "• ").trimEnd());
	return plainInline(lines.join("\n")).replace(BLANK_LINES, "\n\n").trim();
}

export interface LinkSpan {
	end: number;
	start: number;
	url: string;
}

/** The addresses in a text, without the punctuation that follows them. */
export function linksIn(text: string): LinkSpan[] {
	return [...text.matchAll(LINKS)].map((match) => {
		const url = match[0].replace(URL_TAIL, "");
		return { end: match.index + url.length, start: match.index, url };
	});
}

export interface TextLimit {
	/** The most the network takes, in characters a reader would count. */
	characters: number;
	/** What an address counts for; its own length when left out. */
	linkCost?: number;
	/** The most the network takes in UTF-8 bytes. */
	maxBytes?: number;
}

interface Piece {
	bytes: number;
	cost: number;
	text: string;
}

function piecesOf(text: string, limit: TextLimit): Piece[] {
	const pieces: Piece[] = [];
	const addWords = (words: string) => {
		for (const { segment } of graphemes.segment(words)) {
			pieces.push({ bytes: bytesOf(segment), cost: 1, text: segment });
		}
	};
	let at = 0;
	for (const link of linksIn(text)) {
		addWords(text.slice(at, link.start));
		pieces.push({
			bytes: bytesOf(link.url),
			cost: limit.linkCost ?? link.url.length,
			text: link.url,
		});
		at = link.end;
	}
	addWords(text.slice(at));
	return pieces;
}

function sizeOf(pieces: readonly Piece[]): { bytes: number; cost: number } {
	let bytes = 0;
	let cost = 0;
	for (const piece of pieces) {
		bytes += piece.bytes;
		cost += piece.cost;
	}
	return { bytes, cost };
}

/** Steps a cut back to the end of a word, when one is near. */
function wordEnd(pieces: readonly Piece[], cut: number): number {
	if (SPACE.test(pieces[cut]?.text ?? " ")) {
		return cut;
	}
	for (let i = cut - 1; i > 0 && i > cut - WORD_REACH; i--) {
		if (SPACE.test(pieces[i]?.text ?? "")) {
			return i;
		}
	}
	return cut;
}

/**
 * The text with the link to the post under it. Too long, it is cut at a
 * word, never inside an address or an emoji, and gets an ellipsis.
 */
export function fitText(
	text: string,
	postUrl: string,
	limit: TextLimit
): string {
	const ending = `\n\n${postUrl}`;
	const taken = sizeOf(piecesOf(ending, limit));
	const room = limit.characters - taken.cost;
	const roomBytes = (limit.maxBytes ?? Number.POSITIVE_INFINITY) - taken.bytes;
	const pieces = piecesOf(text, limit);
	const size = sizeOf(pieces);
	if (size.cost <= room && size.bytes <= roomBytes) {
		return `${text}${ending}`;
	}
	let cost = 1;
	let bytes = bytesOf(ELLIPSIS);
	let cut = 0;
	for (const piece of pieces) {
		cost += piece.cost;
		bytes += piece.bytes;
		if (cost > room || bytes > roomBytes) {
			break;
		}
		cut += 1;
	}
	const kept = pieces
		.slice(0, wordEnd(pieces, cut))
		.map((piece) => piece.text)
		.join("")
		.trimEnd();
	return kept ? `${kept}${ELLIPSIS}${ending}` : postUrl;
}

export interface LinkFacet {
	features: { $type: "app.bsky.richtext.facet#link"; uri: string }[];
	index: { byteEnd: number; byteStart: number };
}

/** Bluesky's marks for the addresses in a text, counted in UTF-8 bytes. */
export function linkFacets(text: string): LinkFacet[] {
	return linksIn(text).map((link) => {
		const byteStart = bytesOf(text.slice(0, link.start));
		return {
			features: [{ $type: "app.bsky.richtext.facet#link", uri: link.url }],
			index: { byteEnd: byteStart + bytesOf(link.url), byteStart },
		};
	});
}
