import type { Metadata } from "next";
import { buildMetadata } from "./metadata";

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

/** Metadata of a tool, skill or MCP page, with the entry's own share card. */
export function entryMetadata(
	kind: EntryPageKind,
	entry: { description?: string; name: string; slug: string; tagline: string }
): Metadata {
	const slug = encodeURIComponent(entry.slug);
	return buildMetadata({
		title: entryTitle(kind, entry.name),
		description: entry.tagline || entry.description,
		image: `/og/${kind}/${slug}`,
		imageAlt: entry.name,
		path: `${ENTRY_PATHS[kind]}/${slug}`,
	});
}
