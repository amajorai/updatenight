import { clampDescription, SITE_NAME } from "./metadata";
import { LIST_PAGES, NEWS_FEEDS, STATIC_PAGES, TOOLS_FEED } from "./pages";

/**
 * /llms.txt and /llms-full.txt (the llmstxt.org format): a short markdown
 * map of the site for AI assistants and AI search, and a longer one with the
 * newest published entries of each kind.
 */

/** Entries per kind in /llms-full.txt. */
export const LLMS_FULL_PER_KIND = 100;

const SITE_SUMMARY =
	"Update Night is a hub of AI and developer tools, agent skills, MCP servers, UI component libraries and components, plus AI developer news, built from links a developer community shares on Discord and Telegram.";

const WHITESPACE = /\s+/g;
const LINK_TEXT_BREAKERS = /[[\]]/g;

/** One line of plain text, safe inside a markdown link text. */
function lineText(value: string): string {
	return value.replace(WHITESPACE, " ").replace(LINK_TEXT_BREAKERS, "").trim();
}

function link(siteUrl: string, title: string, path: string, note?: string) {
	const url = path === "/" ? siteUrl : `${siteUrl}${path}`;
	const tail = note ? `: ${lineText(note)}` : "";
	return `- [${lineText(title)}](${url})${tail}`;
}

/** Catalog sections, in the order the site shows them. */
export const LLMS_SECTIONS = [
	{ kind: "tool", title: "AI tools", path: "/tools" },
	{ kind: "skill", title: "Agent skills", path: "/skills" },
	{ kind: "mcp", title: "MCP servers", path: "/mcp" },
	{
		kind: "component-library",
		title: "UI component libraries",
		path: "/libraries",
	},
] as const;

export interface LlmsOptions {
	/**
	 * The public newsletter switch (src/lib/newsletter-public.ts): the
	 * newsletter is listed only while it is on.
	 */
	newsletter: boolean;
}

export function buildLlmsTxt(
	siteUrl: string,
	{ newsletter }: LlmsOptions
): string {
	return [
		`# ${SITE_NAME}`,
		"",
		`> ${SITE_SUMMARY}`,
		"",
		"Every catalog entry has its own page with a summary, its homepage, repository and docs links, and an install snippet where one is known. Only published entries are listed.",
		"",
		"## Main sections",
		"",
		link(
			siteUrl,
			"AI tools",
			"/directory?type=tools",
			LIST_PAGES.tools.description
		),
		link(
			siteUrl,
			"AI agents",
			"/directory?type=agents",
			LIST_PAGES.agents.description
		),
		link(
			siteUrl,
			"Agent skills",
			"/directory?type=skills",
			LIST_PAGES.skills.description
		),
		link(
			siteUrl,
			"MCP servers",
			"/directory?type=mcp",
			LIST_PAGES.mcp.description
		),
		link(
			siteUrl,
			"UI component libraries",
			"/directory?type=components",
			LIST_PAGES.libraries.description
		),
		link(siteUrl, "News", "/news", LIST_PAGES.news.description),
		...(newsletter
			? [
					link(
						siteUrl,
						"Newsletter",
						"/newsletter",
						"A short weekly email with the best new tools and news, and the archive of past issues."
					),
				]
			: []),
		link(
			siteUrl,
			"Publishers",
			"/publishers",
			"Companies and organizations behind the entries."
		),
		link(
			siteUrl,
			"Directory",
			"/directory",
			STATIC_PAGES.directory.description
		),
		link(siteUrl, "Pricing", "/pricing", STATIC_PAGES.pricing.description),
		link(siteUrl, "Brand kit", "/brand", STATIC_PAGES.brandKit.description),
		"",
		"## Feeds and sitemaps",
		"",
		link(siteUrl, "News, RSS", NEWS_FEEDS.rss),
		link(siteUrl, "News, Atom", NEWS_FEEDS.atom),
		link(siteUrl, "News, JSON Feed", NEWS_FEEDS.json),
		link(siteUrl, "New tools, RSS", TOOLS_FEED),
		link(siteUrl, "Sitemap index", "/sitemap.xml"),
		"",
		"## Optional",
		"",
		link(
			siteUrl,
			"Full list",
			"/llms-full.txt",
			`the newest ${LLMS_FULL_PER_KIND} published entries of each kind`
		),
		"",
	].join("\n");
}

export interface LlmsEntry {
	name: string;
	/** Site path of the entry page. */
	path: string;
	summary?: string;
}

export interface LlmsSection {
	entries: LlmsEntry[];
	path: string;
	title: string;
}

export function buildLlmsFullTxt(
	siteUrl: string,
	sections: readonly LlmsSection[]
): string {
	const lines = [`# ${SITE_NAME}`, "", `> ${SITE_SUMMARY}`, ""];
	for (const section of sections) {
		const entries = section.entries
			.filter((entry) => lineText(entry.name) !== "")
			.slice(0, LLMS_FULL_PER_KIND);
		const all = `All ${section.title.toLowerCase()}`;
		lines.push(`## ${section.title}`, "", link(siteUrl, all, section.path));
		for (const entry of entries) {
			const summary = clampDescription(entry.summary);
			lines.push(link(siteUrl, entry.name, entry.path, summary));
		}
		lines.push("");
	}
	return lines.join("\n");
}
