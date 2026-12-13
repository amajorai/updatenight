/**
 * A small MIME reader for inbound replies: headers (unfolded, RFC 2047
 * words decoded), multipart bodies, base64 and quoted-printable, and the
 * common charsets. It keeps only what the inbox needs: the plain text
 * (or the text of the HTML part when there is no plain one) and a few
 * headers. Attachments are never stored.
 */

const MAX_DEPTH = 5;
const MAX_TEXT_CHARS = 20_000;
const HEADER_BODY_RE = /\r?\n\r?\n/;
const FOLD_RE = /\r?\n[ \t]+/g;
const LINE_RE = /\r?\n/;
const ENCODED_WORD_RE = /=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g;
const BETWEEN_WORDS_RE = /(\?=)\s+(=\?)/g;
const QP_SOFT_BREAK_RE = /=\r?\n/g;
const QP_BYTE_RE = /=([0-9A-Fa-f]{2})/g;
const UNDERSCORE_RE = /_/g;
const PARAM_RE = /;\s*([a-z0-9*-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;\s]+))/gi;
const ANGLE_ADDRESS_RE = /<([^<>\s]+@[^<>\s]+)>/;
const BARE_ADDRESS_RE = /([^\s<>"',;:]+@[^\s<>"',;:]+)/;
const SCRIPT_STYLE_RE = /<(script|style)\b[\s\S]*?<\/\1>/gi;
const BLOCK_RE = /<\/?(?:p|div|br|li|tr|h[1-6]|blockquote)\b[^>]*>/gi;
const TAG_RE = /<[^>]+>/g;
const ENTITY_RE = /&(nbsp|amp|lt|gt|quot|#39);/g;
const SPACES_RE = /[ \t]+/g;
const BLANK_LINES_RE = /\n{3,}/g;
const LEADING_BREAK_RE = /^\r?\n/;
const ENTITIES: Record<string, string> = {
	nbsp: " ",
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	"#39": "'",
};

export interface ParsedMail {
	autoSubmitted: string | null;
	date: string | null;
	from: string | null;
	inReplyTo: string | null;
	messageId: string | null;
	references: string | null;
	subject: string;
	text: string;
}

interface Part {
	body: string;
	headers: Map<string, string>;
}

/** Bytes as a one-char-per-byte string, so offsets stay byte offsets. */
function binary(raw: string | Uint8Array): string {
	return typeof raw === "string" ? raw : Buffer.from(raw).toString("latin1");
}

function decodeBytes(bytes: string, charset: string): string {
	const buffer = Buffer.from(bytes, "latin1");
	try {
		return new TextDecoder(charset.toLowerCase() || "utf-8").decode(buffer);
	} catch {
		return new TextDecoder("utf-8").decode(buffer);
	}
}

function decodeQuotedPrintable(body: string, header = false): string {
	const text = header ? body.replace(UNDERSCORE_RE, " ") : body;
	return text
		.replace(QP_SOFT_BREAK_RE, "")
		.replace(QP_BYTE_RE, (_match, hex: string) =>
			String.fromCharCode(Number.parseInt(hex, 16))
		);
}

/** A header value with its RFC 2047 encoded words decoded. */
export function decodeHeader(value: string): string {
	return value
		.replace(BETWEEN_WORDS_RE, "$1$2")
		.replace(
			ENCODED_WORD_RE,
			(_match, charset: string, encoding: string, text: string) => {
				const bytes =
					encoding.toLowerCase() === "b"
						? Buffer.from(text, "base64").toString("latin1")
						: decodeQuotedPrintable(text, true);
				return decodeBytes(bytes, charset);
			}
		)
		.trim();
}

function splitPart(raw: string): Part {
	const match = HEADER_BODY_RE.exec(raw);
	const head = match ? raw.slice(0, match.index) : raw;
	const body = match ? raw.slice(match.index + match[0].length) : "";
	const headers = new Map<string, string>();
	for (const line of head.replace(FOLD_RE, " ").split(LINE_RE)) {
		const colon = line.indexOf(":");
		if (colon > 0) {
			const name = line.slice(0, colon).trim().toLowerCase();
			if (!headers.has(name)) {
				headers.set(name, line.slice(colon + 1).trim());
			}
		}
	}
	return { headers, body };
}

/** The media type and parameters of a Content-Type value. */
export function contentType(value: string | undefined): {
	params: Record<string, string>;
	type: string;
} {
	const text = value ?? "text/plain";
	const type = (text.split(";")[0] ?? "").trim().toLowerCase() || "text/plain";
	const params: Record<string, string> = {};
	for (const match of text.matchAll(PARAM_RE)) {
		params[(match[1] ?? "").toLowerCase()] = match[2] ?? match[3] ?? "";
	}
	return { type, params };
}

function decodeBody(part: Part): string {
	const encoding = (part.headers.get("content-transfer-encoding") ?? "")
		.trim()
		.toLowerCase();
	const { params } = contentType(part.headers.get("content-type"));
	let bytes = part.body;
	if (encoding === "base64") {
		bytes = Buffer.from(part.body.replace(/\s+/g, ""), "base64").toString(
			"latin1"
		);
	} else if (encoding === "quoted-printable") {
		bytes = decodeQuotedPrintable(part.body);
	}
	return decodeBytes(bytes, params.charset ?? "utf-8");
}

/** The visible text of an HTML body. */
export function htmlBodyText(html: string): string {
	return html
		.replace(SCRIPT_STYLE_RE, " ")
		.replace(BLOCK_RE, "\n")
		.replace(TAG_RE, "")
		.replace(ENTITY_RE, (_match, name: string) => ENTITIES[name] ?? "")
		.replace(SPACES_RE, " ")
		.replace(BLANK_LINES_RE, "\n\n")
		.trim();
}

function childParts(part: Part, boundary: string): Part[] {
	const marker = `--${boundary}`;
	const sections = part.body.split(marker).slice(1);
	const children: Part[] = [];
	for (const section of sections) {
		if (section.startsWith("--")) {
			break;
		}
		children.push(splitPart(section.replace(LEADING_BREAK_RE, "")));
	}
	return children;
}

/** The best text of a part: plain text first, then HTML, then reports. */
function bestText(
	part: Part,
	depth: number
): { html: boolean; text: string } | null {
	const { type, params } = contentType(part.headers.get("content-type"));
	if (
		(part.headers.get("content-disposition") ?? "").startsWith("attachment")
	) {
		return null;
	}
	if (type.startsWith("multipart/") && params.boundary && depth < MAX_DEPTH) {
		const found = childParts(part, params.boundary)
			.map((child) => bestText(child, depth + 1))
			.filter((item) => item !== null);
		return found.find((item) => !item.html) ?? found[0] ?? null;
	}
	if (type === "text/plain" || type === "message/delivery-status") {
		return { html: false, text: decodeBody(part) };
	}
	if (type === "text/html") {
		return { html: true, text: htmlBodyText(decodeBody(part)) };
	}
	return null;
}

/** The address in a From or To header value, lower case, or null. */
export function headerAddress(value: string | null): string | null {
	if (!value) {
		return null;
	}
	const match = ANGLE_ADDRESS_RE.exec(value) ?? BARE_ADDRESS_RE.exec(value);
	return match?.[1]?.toLowerCase() ?? null;
}

/** Reads one raw email (RFC 5322 with MIME). */
export function parseMime(raw: string | Uint8Array): ParsedMail {
	const root = splitPart(binary(raw));
	const header = (name: string) => {
		const value = root.headers.get(name);
		return value === undefined ? null : decodeHeader(value);
	};
	const text = bestText(root, 0)?.text ?? "";
	return {
		from: header("from"),
		subject: header("subject") ?? "",
		date: header("date"),
		messageId: header("message-id"),
		inReplyTo: header("in-reply-to"),
		references: header("references"),
		autoSubmitted: header("auto-submitted"),
		text: text.replace(/\r\n/g, "\n").trim().slice(0, MAX_TEXT_CHARS),
	};
}
