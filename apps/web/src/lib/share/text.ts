import { cutText } from "../cut-text";
import type { SharePageKind } from "./links";

/** Longest prefilled post, so it fits on X with the link (23 characters) and room to edit. */
export const SHARE_TEXT_MAX = 200;

// The en and em dash, built from their code points so this file holds neither
// character (the formatter would turn a \u escape into the character itself).
export const LONG_DASHES = String.fromCharCode(0x20_13, 0x20_14);
const DASHES = new RegExp(`\\s*[${LONG_DASHES}]\\s*`, "g");
const SPACES = /\s+/g;
const TRAILING_PUNCTUATION = /[\s,.;:]+$/;
const TRAILING_STOP = /[.\s]+$/;

/** One line of data for a post: no long dashes, no line breaks, no stray spaces. */
export function cleanShareLine(value: string | null | undefined): string {
	return (value ?? "").replace(DASHES, ", ").replace(SPACES, " ").trim();
}

/** Cuts at a word so the whole text fits `max`, and marks the cut with "...". */
export function clampText(value: string, max: number): string {
	if (value.length <= max) {
		return value;
	}
	const room = cutText(value, Math.max(0, max - 3));
	const space = room.lastIndexOf(" ");
	const cut = space > max / 2 ? room.slice(0, space) : room;
	return `${cut.replace(TRAILING_PUNCTUATION, "")}...`;
}

function withTagline(lead: string, tagline: string | null | undefined) {
	const line = cleanShareLine(tagline).replace(TRAILING_STOP, "");
	if (!line) {
		return clampText(`${lead}.`, SHARE_TEXT_MAX);
	}
	return clampText(`${lead}: ${line}.`, SHARE_TEXT_MAX);
}

const VISITOR_LEADS: Record<SharePageKind, (name: string) => string> = {
	// Names often carry their kind already ("Harbor MCP"), so the kind is not repeated.
	tool: (name) => `I just found ${name} on Update Night`,
	skill: (name) => `I just found ${name} on Update Night`,
	mcp: (name) => `I just found ${name} on Update Night`,
	library: (name) => `I just found ${name} on Update Night`,
	component: (name) => `I just found ${name} on Update Night`,
	publisher: (name) =>
		`${name} on Update Night, everything they make in one place`,
	person: (name) => `${name} on Update Night`,
	project: (name) => `${name}, a project on Update Night`,
	news: (name) => `${name}, via Update Night`,
	list: (name) => `${name} on Update Night`,
	stack: (name) => `${name}, a stack on Update Night`,
	post: (name) => `${name} on Update Night`,
};

/**
 * The default post for a visitor sharing a page, such as "I just found
 * Harbor MCP on Update Night: query your databases from any agent." Short,
 * from the entry's own name and tagline.
 */
export function shareText({
	kind,
	name,
	tagline,
}: {
	kind: SharePageKind;
	name: string;
	tagline?: string | null;
}): string {
	const lead = VISITOR_LEADS[kind](cleanShareLine(name));
	return kind === "list" ||
		kind === "news" ||
		kind === "person" ||
		kind === "post"
		? clampText(`${lead}.`, SHARE_TEXT_MAX)
		: withTagline(lead, tagline);
}

/**
 * The default post for the people behind a listing ("share your listing"):
 * "Fernwright is on Update Night: ..." for an entry, a line about the whole
 * catalog for a publisher.
 */
export function ownerShareText({
	kind,
	name,
	tagline,
}: {
	kind: SharePageKind;
	name: string;
	tagline?: string | null;
}): string {
	const clean = cleanShareLine(name);
	if (kind === "publisher") {
		return clampText(
			`${clean} is on Update Night. Our tools, skills and MCP servers, all in one place.`,
			SHARE_TEXT_MAX
		);
	}
	return withTagline(`${clean} is on Update Night`, tagline);
}

/** The word after "Share this" in the menu. */
export const SHARE_KIND_LABELS: Record<SharePageKind, string> = {
	tool: "tool",
	skill: "skill",
	mcp: "MCP server",
	library: "library",
	component: "component",
	publisher: "publisher",
	person: "profile",
	project: "project",
	news: "story",
	list: "list",
	stack: "stack",
	post: "post",
};
