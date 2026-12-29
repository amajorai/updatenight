/**
 * Reads the meta tags of a page's head, and of nothing else. Words that
 * visitors wrote also end up in a home page: in its text, in a script's data,
 * in a comment, in the title, inside another tag's attribute. A tag spelled
 * out there says nothing about who runs the site, so none of those count.
 * One pass over the page, however it is written.
 */

/** What a head may hold; the first other tag starts the body. */
const HEAD_TAGS = new Set([
	"base",
	"head",
	"html",
	"link",
	"meta",
	"noscript",
	"script",
	"style",
	"template",
	"title",
]);
/** Their content is text or not part of the page, so it is skipped. */
const SKIPPED = new Set(["noscript", "script", "style", "template", "title"]);
/** Longer than any tag we ask for. */
const MAX_TAG = 500;

const NAME_RE = /[a-z][a-z0-9-]*/y;
const ATTRIBUTE_RE = /([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

/** The place after `mark`, or -1 when it does not come any more. */
function after(page: string, mark: string, from: number): number {
	const found = page.indexOf(mark, from);
	return found === -1 ? -1 : found + mark.length;
}

/** The ">" that closes a tag: one inside a quoted value does not. */
function tagEnd(page: string, from: number): number {
	let quote = "";
	for (let at = from; at < page.length; at++) {
		const char = page.charAt(at);
		if (quote) {
			quote = char === quote ? "" : quote;
		} else if (char === '"' || char === "'") {
			quote = char;
		} else if (char === ">") {
			return at;
		}
	}
	return -1;
}

function attributes(tag: string): Map<string, string> {
	const found = new Map<string, string>();
	for (const match of tag.matchAll(ATTRIBUTE_RE)) {
		const name = match[1] ?? "";
		if (!found.has(name)) {
			found.set(name, match[2] ?? match[3] ?? match[4] ?? "");
		}
	}
	return found;
}

/** The place after a comment or a declaration, or null when it is a tag. */
function afterMarkup(page: string, at: number): number | null {
	if (page.startsWith("<!--", at)) {
		return after(page, "-->", at + 2);
	}
	return page.startsWith("<!", at) || page.startsWith("<?", at)
		? after(page, ">", at)
		: null;
}

/** The place after a tag, and after its content when that is skipped. */
function afterTag(page: string, name: string, end: number): number {
	if (!SKIPPED.has(name)) {
		return end + 1;
	}
	const closing = after(page, `</${name}`, end);
	return closing === -1 ? -1 : after(page, ">", closing);
}

/** The attributes of each meta tag in the head, all in lower case. */
export function headMetas(html: string): Map<string, string>[] {
	const page = html.toLowerCase();
	const metas: Map<string, string>[] = [];
	let at = page.indexOf("<");
	while (at !== -1) {
		let next = afterMarkup(page, at);
		if (next === null) {
			NAME_RE.lastIndex = at + 1;
			const name = NAME_RE.exec(page)?.[0] ?? "";
			const end = HEAD_TAGS.has(name) ? tagEnd(page, NAME_RE.lastIndex) : -1;
			if (end === -1) {
				return metas;
			}
			if (name === "meta" && end - at <= MAX_TAG) {
				metas.push(attributes(page.slice(at + "<meta".length, end)));
			}
			next = afterTag(page, name, end);
		}
		at = next === -1 ? -1 : page.indexOf("<", next);
	}
	return metas;
}
