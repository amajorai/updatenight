// Made-up catalog entries, an event, a stack, a deal, a newsletter issue and
// token usage, so that every kind of page has an example. Entries and issues
// have no public route that makes them; they go straight to the database.

import { mongoJson } from "./real-site.stack.mjs";

const DAY_MS = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY_MS).toISOString();

/**
 * A maker, run by the team `orgId`, with entries of each kind, enough for
 * alternatives. An agent is a tool that lib/agents/registry.ts lists.
 */
function addEntries(orgId) {
	return mongoJson(`
		const now = new Date();
		const times = { createdAt: now, updatedAt: now };
		const brandId = db.brands.insertOne({
			name: "Harbour Tools", slug: "harbour-tools", website: "https://example.com",
			description: "A made-up maker of small tools.", verified: true, orgId: ${JSON.stringify(orgId)}, ...times,
		}).insertedId;
		const categories = { mcp: "MCP", skill: "Agent Skills", tool: "Developer Tools" };
		const made = {};
		const agent = "aider";
		db.entries.deleteMany({ slug: agent });
		for (const [kind, category] of Object.entries(categories)) {
			const slugs = [1, 2, 3, 4].map((nr) => "harbour-" + kind + "-" + nr);
			const rows = (kind === "tool" ? [...slugs, agent] : slugs).map((slug, nr) => ({
				kind, slug, name: "Harbour " + (slug === agent ? "agent" : kind + " " + (nr + 1)),
				tagline: "Reads long logs and says what went wrong",
				description: "A made-up entry of the test site. It reads long logs and says what went wrong.",
				homepageUrl: "https://example.com/" + kind + "/" + nr,
				categories: [category], tags: ["agents", "log-viewer", "log-analysis"], pricing: "free",
				...(kind === "tool" ? { github: { pushedAt: now, stars: 1200 + nr } } : {}),
				body: { overview: "It reads the logs.", keyFeatures: ["Fast", "Small"], gettingStarted: "Open it and drop a log file on it." },
				status: "published", source: { kind: "manual" }, brandId, viewCount: nr,
				publishedAt: now, sharedAt: now, ...times,
			}));
			const ids = Object.values(db.entries.insertMany(rows).insertedIds);
			made[kind] = { id: String(ids[0]), slug: rows[0].slug };
		}
		JSON.stringify({ agent: { slug: agent }, brand: "harbour-tools", ...made });
	`);
}

function addIssue(news) {
	return mongoJson(`
		const now = new Date();
		const day = now.toISOString().slice(0, 10);
		const issue = {
			kind: "weekly", periodKey: day, slug: "weekly-" + day,
			windowStart: new Date(now - 7 * ${DAY_MS}), windowEnd: now, scheduledAt: now, sentAt: now,
			status: "sent", writer: "rules",
			content: {
				subject: "Small models that read long logs", preheader: "And four tools to try",
				intro: "A quiet week with good tools.",
				tools: [{ entryId: "made-up", kind: "tool", slug: "harbour-tool-1", name: "Harbour tool 1", tagline: "Reads long logs", blurb: "Try it on your own logs.", url: "http://localhost:3001/tools/harbour-tool-1" }],
				news: [{ newsId: ${JSON.stringify(news)}, title: "Made-up story 1", blurb: "What changed.", sourceName: "Example News", sourceUrl: "https://example.com/story-0", url: "http://localhost:3001/news/${news}", postedAt: now.toISOString() }],
				trending: [],
			},
			links: [{ url: "http://localhost:3001/tools/harbour-tool-1", label: "Harbour tool 1", section: "tool", clicks: 2, uniqueClicks: 1 }],
			stats: { recipients: 3, sent: 3, delivered: 3, failed: 0, leftOut: 0, opened: 2, opens: 2, clicked: 1, clicks: 2, unsubscribed: 0, bounced: 0, complained: 0 },
			createdAt: now, updatedAt: now,
		};
		JSON.stringify({ id: String(db.newsletterissues.insertOne(issue).insertedId), slug: issue.slug });
	`);
}

async function addDeal(root) {
	const made = await root.call("POST", "/admin/campaigns", {
		countries: ["WW"],
		endsAt: at(5),
		inviteAt: at(-30),
		kinds: ["software"],
		name: "Quiet Week",
		reminderAt: at(-7),
		slug: "quiet-week",
		startsAt: at(-1),
		status: "open",
	});
	const deal = await root.call("POST", "/admin/deals", {
		campaignId: made?.campaign?._id,
		code: "QUIET20",
		countries: ["WW"],
		dealUrl: "https://example.com/deal",
		discountPercent: 20,
		endsAt: at(5),
		headline: "20% off the first year",
		kind: "software",
		merchantName: "Harbour Tools",
		merchantUrl: "https://example.com",
		startsAt: at(-1),
		status: "published",
	});
	return { campaign: made?.campaign?.slug, id: deal?.id ?? deal?.deal?._id };
}

async function addUsage(ada) {
	await ada.call("PATCH", "/usage/settings", {
		usageOnLeaderboard: true,
		usageSharing: true,
	});
	const sync = {
		pricesAsOf: at(0).slice(0, 10),
		rows: [1, 2, 3].map((days) => ({
			cacheReadTokens: 900_000,
			cacheWriteTokens: 40_000,
			costUsd: 1.5 * days,
			day: at(-days).slice(0, 10),
			inputTokens: 120_000,
			model: "made-up-model",
			outputTokens: 30_000,
			project: "log-lantern",
			tool: "claude-code",
		})),
	};
	// First a CLI that sends no computer, then two computers, one of them
	// twice. Only the two computers may count, once each.
	const [laptop, desktop] = [crypto.randomUUID(), crypto.randomUUID()];
	await ada.call("POST", "/usage/sync", sync);
	for (const device of [laptop, desktop, laptop]) {
		await ada.call("POST", "/usage/sync", { ...sync, device });
	}
	const { summary } = await ada.call("GET", "/usage/me");
	const expected = 2 * 3 * (900_000 + 40_000 + 120_000 + 30_000);
	if (summary?.totals.tokens !== expected) {
		throw new Error(
			`Two computers synced ${expected} tokens, but the site counts ${summary?.totals.tokens}.`
		);
	}
}

/** Fills the catalog and returns an address part for each kind of page. */
export async function addCatalog({ ada, news, orgId, root }) {
	const entries = addEntries(orgId);
	const [event, stack, deal] = await Promise.all([
		ada.call("POST", "/community/events", {
			description: "Bring a long log and find the fault together.",
			endsAt: at(8),
			location: "Osaka",
			mode: "in-person",
			prize: "A lantern",
			startsAt: at(7),
			tags: ["agents"],
			title: "Log reading night",
			type: "meetup",
		}),
		ada.call("POST", "/stacks", {
			description: "What we use to read logs.",
			items: ["mcp", "skill", "tool"].map((kind) => ({
				id: entries[kind].id,
				kind,
			})),
			listed: true,
			title: "Log reading stack",
		}),
		addDeal(root),
		addUsage(ada),
	]);
	return {
		deal,
		entries,
		event: event?.id ?? event?.event?.id,
		issue: addIssue(news),
		stack: stack?.id ?? stack?.stack?.id,
	};
}
