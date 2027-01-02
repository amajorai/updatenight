import type { Metadata } from "next";
import {
	type EntryWordsInput,
	entryDescription,
	whatItIs,
} from "./entry-words";
import { buildMetadata, DESCRIPTION_MAX } from "./metadata";

/** The kinds whose pages live at /tools, /skills and /mcp. */
export type EntryPageKind = "mcp" | "skill" | "tool";

const ENTRY_PATHS: Record<EntryPageKind, string> = {
	mcp: "/mcp",
	skill: "/skills",
	tool: "/tools",
};

const MCP_NAME = /\bmcp\b/i;
const ENDS_IN_MCP = /\bmcp$/i;
const SKILL_NAME = /\bskills?\b/i;

/**
 * The page title of an entry. A tool, a skill and an MCP server often share
 * one name ("GitHub"), so the last two say what they are, unless the name
 * already does.
 */
export function entryTitle(kind: EntryPageKind, name: string): string {
	const own = name.trim();
	if (kind === "skill") {
		return SKILL_NAME.test(own) ? own : `${own} agent skill`;
	}
	if (kind === "mcp") {
		if (ENDS_IN_MCP.test(own)) {
			return `${own} server`;
		}
		return MCP_NAME.test(own) ? own : `${own} MCP server`;
	}
	return own;
}

/** Search results cut a title near this length. */
const TITLE_MAX = 65;

/**
 * The title with what the entry is, in the words of its tagline: "Zed: Code
 * editor for teams". Only the name when no part of the tagline fits.
 */
export function entryPageTitle(
	kind: EntryPageKind,
	entry: { name: string; tagline?: string }
): string {
	const title = entryTitle(kind, entry.name);
	const what = whatItIs(
		entry.name.trim(),
		entry.tagline ?? "",
		TITLE_MAX - title.length - 2
	);
	return what ? `${title}: ${what}` : title;
}

/** Metadata of a tool, skill or MCP page, with the entry's own share card. */
export function entryMetadata(
	kind: EntryPageKind,
	entry: EntryWordsInput & { slug: string }
): Metadata {
	const slug = encodeURIComponent(entry.slug);
	return buildMetadata({
		title: entryPageTitle(kind, entry),
		description: entryDescription(entry, DESCRIPTION_MAX),
		image: `/og/${kind}/${slug}`,
		imageAlt: entry.name,
		path: `${ENTRY_PATHS[kind]}/${slug}`,
	});
}
