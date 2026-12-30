// More made-up entries, agents and news outlets with logos of their own, for
// the features that need full lists. Every function can be called more than
// once: the second time it finds its rows and adds nothing. All of it is weeks
// old, so the newest things of the other features stay on top.

import { mongo } from "./real-site.stack.mjs";

export const LOGOS = "logos.example";
export const LONG_NAME =
	"Harbour lantern for very long logs from many machines at once";

/** Slugs that src/lib/agents/registry.ts lists. */
export const AGENTS = [
	["claude-code-kb8wfi", "Harbour Code"],
	["codex-cli", "Lantern CLI"],
	["gemini-cli", "Tide CLI"],
	["cline", "Cove"],
	["goose-grgqhy", LONG_NAME],
	["kilo-code", "Kilo Harbour"],
	["amp", "Buoy"],
	["cursor-cli", "Pier CLI"],
];

/** Runs in the database's shell: times, an entry and what it takes. */
const ROWS = `
	const ago = (days) => new Date(Date.now() - days * 86400000);
	const logo = (kind, nr) => "https://${LOGOS}/" + kind + "/" + nr + ".svg";
	const entry = (kind, slug, name, days, more) => ({
		kind, slug, name,
		tagline: "Reads long logs and says what went wrong",
		description: "A made-up entry of the test site. It reads long logs and says what went wrong.",
		homepageUrl: "https://example.com/" + slug,
		categories: [{ "component-library": "UI Components", mcp: "MCP", skill: "Agent Skills", tool: "Developer Tools" }[kind]],
		tags: ["agents"], pricing: "free",
		body: { overview: "It reads the logs.", keyFeatures: ["Fast", "Small"], gettingStarted: "Open it and drop a log file on it." },
		status: "published", source: { kind: "manual" }, viewCount: 0,
		publishedAt: ago(days), sharedAt: ago(days), createdAt: ago(days), updatedAt: ago(days), ...more,
	});
`;

export function addAgents() {
	mongo(`${ROWS}
		const agents = ${JSON.stringify(AGENTS)};
		if (!db.entries.countDocuments({ slug: agents[0][0], "source.kind": "manual" })) {
			db.entries.deleteMany({ slug: { $in: agents.map(([slug]) => slug) } });
			db.entries.insertMany(agents.map(([slug, name], nr) => entry("tool", slug, name, 30 + nr, {
				...(nr % 3 === 2 ? {} : { logo: logo("agent", nr) }),
				categories: nr % 2 ? ["AI Agents"] : ["AI Agents", "Developer Tools"],
			})));
		}
	`);
}

/** Twenty of each kind; the first logo of each kind does not load. */
export function addEntries() {
	mongo(`${ROWS}
		if (!db.entries.countDocuments({ slug: "shelf-tool-0" })) {
			const names = ["Anchor", "Beacon", "Cove", "Drift", "Eddy", "Fathom", "Gull", "Hull", "Inlet", "Jetty", "Keel", "Lagoon", "Mast", "Nautilus", "Oar", "Pilot", "Quay", "Reef", "Sail", ${JSON.stringify(LONG_NAME)}];
			db.entries.insertMany(["component-library", "mcp", "skill", "tool"].flatMap((kind) => names.map((name, nr) =>
				entry(kind, "shelf-" + kind + "-" + nr, name + " " + kind.split("-")[0], 40 + nr, {
					github: { stars: 9000 - nr * 100 },
					logo: nr === 0 ? "https://${LOGOS}/missing/" + kind + ".svg" : logo(kind, nr),
				}))));
		}
	`);
}

/**
 * Thirty news outlets, the first ones with the most stories: a black mark
 * without a background, a coloured one, one whose logo does not load and one
 * without a logo.
 */
export function addOutlets() {
	mongo(`${ROWS}
		if (!db.brands.countDocuments({ slug: "outlet-0" })) {
			const names = ["Black Mark Daily", "Color Post", "Lost Logo Times", "No Logo Weekly", "The Very Long Name of a Newspaper From a Harbour Town That Never Sleeps"];
			for (let nr = 0; nr < 30; nr += 1) {
				const host = "outlet-" + nr + ".example";
				const picture = [logo("black", nr), logo("outlet", nr), "https://${LOGOS}/missing/" + nr + ".svg", undefined][nr % 4 === 3 && nr > 3 ? 1 : nr < 4 ? nr : nr % 2];
				const brandId = db.brands.insertOne({
					name: names[nr] ?? "Outlet number " + nr, slug: "outlet-" + nr, outletKey: host, createdFrom: "news",
					website: "https://" + host, verified: false, createdAt: ago(60), updatedAt: ago(60),
					...(picture ? { logo: picture } : {}),
					...(nr % 3 ? { description: "Made-up news about small models and long logs." } : {}),
				}).insertedId;
				const count = [30, 8, 6, 5, 4][nr] ?? 1;
				db.news.insertMany(Array.from({ length: count }, (_, at) => ({
					title: "Story " + (at + 1) + " of " + (names[nr] ?? "outlet " + nr) + ": what the night shift learned from its logs",
					summary: "A made-up story of a made-up outlet. It says what changed and who it is for.",
					sourceUrl: "https://" + host + "/story-" + at, sourceKey: "https://" + host + "/story-" + at,
					sourceName: names[nr] ?? "Outlet number " + nr, brandId,
					postedAt: ago(14 + at + nr / 40), ingestedAt: ago(14 + at), status: "published", topics: ["agents"],
					category: "update", createdAt: ago(14 + at), updatedAt: ago(14 + at),
				})));
			}
		}
	`);
}
