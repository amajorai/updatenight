const NAME = "[A-Za-z_][\\w.:-]*";
const DECLARATION = /^<\?xml\s+version="1\.0"(\s+encoding="[\w-]+")?\s*\?>/;
const OPEN_TAG = new RegExp(
	`^<(${NAME})((?:\\s+${NAME}\\s*=\\s*(?:"[^"<]*"|'[^'<]*'))*)\\s*(/?)>$`
);
const CLOSE_TAG = new RegExp(`^</(${NAME})\\s*>$`);
const ATTRIBUTE = new RegExp(`(${NAME})\\s*=`, "g");
const ENTITY = /&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi;
const TOKEN = /<!--[\s\S]*?-->|<[^<>]*>|[^<]+|</g;

/** True for a character XML 1.0 does not allow anywhere in a document. */
function forbiddenChar(code: number): boolean {
	const allowedControl = code === 0x09 || code === 0x0a || code === 0x0d;
	return (
		(code < 0x20 && !allowedControl) || code === 0xff_fe || code === 0xff_ff
	);
}

function checkText(text: string, where: string): void {
	if (text.replace(ENTITY, "").includes("&")) {
		throw new Error(`Bare "&" ${where}`);
	}
	for (let i = 0; i < text.length; i += 1) {
		if (forbiddenChar(text.charCodeAt(i))) {
			throw new Error(`Character XML forbids ${where}`);
		}
	}
}

interface XmlState {
	/** Names of the elements open at this point, outermost first. */
	open: string[];
	roots: number;
}

function readText(token: string, state: XmlState): void {
	if (state.open.length === 0 && token.trim() !== "") {
		throw new Error(`Text outside the root element: ${token.trim()}`);
	}
	checkText(token, `in the text of <${state.open.at(-1) ?? ""}>`);
}

function readCloseTag(name: string | undefined, state: XmlState): void {
	const expected = state.open.pop();
	if (expected !== name) {
		throw new Error(`</${name}> closes <${expected ?? "nothing"}>`);
	}
}

function readOpenTag(token: string, state: XmlState): void {
	const tag = OPEN_TAG.exec(token);
	if (!tag) {
		throw new Error(`Malformed tag: ${token}`);
	}
	const [, name = "", attributes = "", selfClosing] = tag;
	const names = [...attributes.matchAll(ATTRIBUTE)].map((match) => match[1]);
	if (new Set(names).size !== names.length) {
		throw new Error(`Repeated attribute in <${name}>`);
	}
	checkText(attributes, `in an attribute of <${name}>`);
	if (state.open.length === 0) {
		state.roots += 1;
		if (state.roots > 1) {
			throw new Error(`Second root element <${name}>`);
		}
	}
	if (!selfClosing) {
		state.open.push(name);
	}
}

function readToken(token: string, state: XmlState): void {
	if (token.startsWith("<!--")) {
		return;
	}
	if (!token.startsWith("<")) {
		readText(token, state);
		return;
	}
	const close = CLOSE_TAG.exec(token);
	if (close) {
		readCloseTag(close[1], state);
		return;
	}
	readOpenTag(token, state);
}

/**
 * Throws unless `xml` is a well-formed XML document: the declaration first,
 * one root element, every tag closed in order, attributes quoted and unique,
 * and only the predefined or numeric entities. Covers what this site's
 * sitemaps and feeds write (no DTDs, CDATA or processing instructions).
 */
export function assertWellFormedXml(xml: string): void {
	const declaration = DECLARATION.exec(xml);
	if (!declaration) {
		throw new Error("No XML declaration at the start");
	}
	const state: XmlState = { open: [], roots: 0 };
	for (const [token] of xml.slice(declaration[0].length).matchAll(TOKEN)) {
		readToken(token, state);
	}
	if (state.roots === 0) {
		throw new Error("No root element");
	}
	if (state.open.length > 0) {
		throw new Error(`Unclosed <${state.open.join("> <")}>`);
	}
}
