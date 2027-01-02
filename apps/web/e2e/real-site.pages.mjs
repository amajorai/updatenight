// Every page of the site with a real address for each. The list comes from the
// files in apps/web/app, so a new page is opened without being named here; a
// new [part] in an address needs a sample below.

import { readdirSync } from "node:fs";
import path from "node:path";
import { mongoJson, REPO } from "./real-site.stack.mjs";

const APP = path.join(REPO, "apps/web/app");
const PAGE_FILE = /(^|\/)page\.tsx$/;
const LAST_SLASH = /\/$/;
const GROUP = /^\(.*\)$/;
const PART = /\[{1,2}(?:\.\.\.)?([^\]]+)\]{1,2}/;
/** Pages that show an error on purpose. */
const LEFT_OUT = new Set(["/debug/error"]);

/** "/tools/[slug]/alternatives" for every page file. */
export function patterns() {
	return readdirSync(APP, { recursive: true })
		.map((file) => file.replaceAll("\\", "/"))
		.filter((file) => PAGE_FILE.test(file) && !file.startsWith("@"))
		.map(
			(file) =>
				`/${file
					.split("/")
					.slice(0, -1)
					.filter((part) => !GROUP.test(part))
					.join("/")}`
		)
		.filter((pattern) => !LEFT_OUT.has(pattern))
		.sort();
}

/** A single component of the real catalog, which the server brings along. */
function catalogSamples() {
	return mongoJson(`
		JSON.stringify({
			component: db.entries.findOne(
				{ status: "published", componentLibrarySlug: { $exists: true, $ne: null } },
				{ slug: 1, componentLibrarySlug: 1, componentSlug: 1 }
			),
			entries: db.entries.countDocuments(),
			kinds: db.entries.distinct("kind"),
		});
	`);
}

/** The addresses to open, and the pages this site has no example of. */
export function addresses(seeded) {
	const found = catalogSamples();
	const { deal, entries, event, issue, stack } = seeded.catalog;
	const samples = {
		"/accept-invitation/[id]": ["made-up"],
		"/admin/deals/[id]": [deal.id],
		"/admin/insights/[handle]": ["ada"],
		"/admin/newsletter/issues/[id]": [issue.id],
		"/agents/[slug]": [entries.agent.slug],
		"/articles/[id]": [seeded.article],
		"/articles/[id]/edit": [seeded.article],
		"/brands/[slug]": [entries.brand],
		"/deals/[campaign]": [deal.campaign],
		"/deals/[campaign]/[deal]": [deal.campaign, deal.id],
		"/docs/[[...slug]]": [""],
		"/events/[eventId]": [event],
		"/insights/posts/[id]": [seeded.post],
		"/jobs/[slug]": [seeded.job],
		"/libraries/[slug]": [found.component?.componentLibrarySlug],
		"/libraries/[slug]/[componentSlug]": [
			found.component?.componentLibrarySlug,
			found.component?.componentSlug ?? found.component?.slug,
		],
		"/mcp/[slug]": [entries.mcp.slug],
		"/mcp/[slug]/alternatives": [entries.mcp.slug],
		"/mcp/category/[category]": ["mcp"],
		"/messages/[id]": [seeded.conversation],
		"/news/[id]": [seeded.news],
		"/newsletter/[slug]": [issue.slug],
		"/org/[slug]": ["lantern-works"],
		"/people/[handle]": ["ada"],
		"/people/[handle]/followers": ["ada"],
		"/people/[handle]/following": ["ada"],
		"/posts/[id]": [seeded.post],
		"/posts/[id]/stats": [seeded.post],
		"/projects/[projectId]": [seeded.project],
		"/publishers/[slug]": [entries.brand],
		"/publishers/[slug]/claim": [entries.brand],
		"/publishers/[slug]/followers": [entries.brand],
		"/publishers/[slug]/stats": [entries.brand],
		"/skills/[slug]": [entries.skill.slug],
		"/skills/[slug]/alternatives": [entries.skill.slug],
		"/skills/category/[category]": ["agent-skills"],
		"/stacks/[id]": [stack],
		"/tags/[tag]": ["agents"],
		"/tools/[slug]": [entries.tool.slug],
		"/tools/[slug]/alternatives": [entries.tool.slug],
		"/tools/category/[category]": ["developer-tools"],
		"/tools/compare/[pair]": ["harbour-tool-1-vs-harbour-tool-2"],
	};
	const open = [];
	const missing = [];
	for (const pattern of patterns()) {
		if (!PART.test(pattern)) {
			open.push({ path: pattern, pattern });
			continue;
		}
		const values = samples[pattern];
		if (
			!values ||
			values.some((value) => value === undefined || value === null)
		) {
			missing.push(pattern);
			continue;
		}
		let address = pattern;
		for (const value of values) {
			address = address.replace(PART, encodeURIComponent(value));
		}
		open.push({ path: address.replace(LAST_SLASH, "") || "/", pattern });
	}
	return {
		catalog: { entries: found.entries, kinds: found.kinds },
		missing,
		open,
	};
}
