import "dotenv/config";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
	CallToolRequestSchema,
	ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { connectMongo, Entry, News } from "@updatenight/db";
import type { Entry as EntryType, NewsItem } from "@updatenight/types";

function appendRef(url: string): string {
	try {
		const u = new URL(url);
		u.searchParams.set("ref", "updatenight");
		return u.toString();
	} catch {
		return url;
	}
}

const server = new Server(
	{ name: "updatenight", version: "1.0.0" },
	{ capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
	tools: [
		{
			name: "un.search",
			description:
				"Search the Update Night catalog for AI dev tools, skills, and MCP servers.",
			inputSchema: {
				type: "object",
				properties: {
					q: { type: "string", description: "Search query" },
					kind: {
						type: "string",
						enum: ["tool", "skill", "mcp"],
						description: "Filter by type",
					},
					limit: {
						type: "number",
						default: 10,
						description: "Max results (1-24)",
					},
				},
				required: ["q"],
			},
		},
		{
			name: "un.getEntry",
			description: "Get a single catalog entry by kind and slug.",
			inputSchema: {
				type: "object",
				properties: {
					kind: { type: "string", enum: ["tool", "skill", "mcp"] },
					slug: { type: "string", description: "URL slug of the entry" },
				},
				required: ["kind", "slug"],
			},
		},
		{
			name: "un.listByCategory",
			description: "List catalog entries by kind and category.",
			inputSchema: {
				type: "object",
				properties: {
					kind: { type: "string", enum: ["tool", "skill", "mcp"] },
					category: {
						type: "string",
						description: "Category slug, e.g. 'agent-framework'",
					},
					limit: { type: "number", default: 12 },
				},
				required: ["kind", "category"],
			},
		},
		{
			name: "un.listNews",
			description:
				"List recent news items from the Update Night news timeline.",
			inputSchema: {
				type: "object",
				properties: {
					days: {
						type: "number",
						default: 7,
						description: "Number of days to look back",
					},
				},
			},
		},
	],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
	await connectMongo();
	const { name, arguments: args } = request.params;

	if (name === "un.search") {
		const {
			q,
			kind,
			limit = 10,
		} = args as { q: string; kind?: string; limit?: number };
		const filter: Record<string, unknown> = {
			status: "published",
			$text: { $search: q },
		};
		if (kind) {
			filter.kind = kind;
		}
		const entries = (await Entry.find(filter)
			.sort({ score: { $meta: "textScore" } })
			.limit(Math.min(limit, 24))
			.lean()) as unknown as EntryType[];

		return {
			content: [
				{
					type: "text",
					text: JSON.stringify(
						entries.map((e) => ({
							kind: e.kind,
							slug: e.slug,
							name: e.name,
							tagline: e.tagline,
							pricing: e.pricing,
							categories: e.categories,
							homepageUrl: appendRef(e.homepageUrl),
							installSnippet: e.installSnippet,
							url: appendRef(`https://updatenight.com/${e.kind}s/${e.slug}`),
						})),
						null,
						2
					),
				},
			],
		};
	}

	if (name === "un.getEntry") {
		const { kind, slug } = args as { kind: string; slug: string };
		const entry = (await Entry.findOne({
			kind,
			slug,
			status: "published",
		}).lean()) as unknown as EntryType | null;
		if (!entry) {
			return {
				content: [{ type: "text", text: `Entry not found: ${kind}/${slug}` }],
				isError: true,
			};
		}
		return {
			content: [
				{
					type: "text",
					text: JSON.stringify(
						{
							kind: entry.kind,
							slug: entry.slug,
							name: entry.name,
							tagline: entry.tagline,
							description: entry.description,
							pricing: entry.pricing,
							pricingNotes: entry.pricingNotes,
							categories: entry.categories,
							tags: entry.tags,
							homepageUrl: appendRef(entry.homepageUrl),
							repoUrl: entry.repoUrl ? appendRef(entry.repoUrl) : undefined,
							docsUrl: entry.docsUrl ? appendRef(entry.docsUrl) : undefined,
							installSnippet: entry.installSnippet,
							discountCode: entry.discountCode,
							discountValue: entry.discountValue,
							url: appendRef(
								`https://updatenight.com/${entry.kind}s/${entry.slug}`
							),
						},
						null,
						2
					),
				},
			],
		};
	}

	if (name === "un.listByCategory") {
		const {
			kind,
			category,
			limit = 12,
		} = args as { kind: string; category: string; limit?: number };
		const entries = (await Entry.find({
			kind,
			categories: category,
			status: "published",
		})
			.sort({ publishedAt: -1 })
			.limit(Math.min(limit, 50))
			.lean()) as unknown as EntryType[];

		return {
			content: [
				{
					type: "text",
					text: JSON.stringify(
						entries.map((e) => ({
							kind: e.kind,
							slug: e.slug,
							name: e.name,
							tagline: e.tagline,
							pricing: e.pricing,
							homepageUrl: appendRef(e.homepageUrl),
							url: appendRef(`https://updatenight.com/${e.kind}s/${e.slug}`),
						})),
						null,
						2
					),
				},
			],
		};
	}

	if (name === "un.listNews") {
		const { days = 7 } = args as { days?: number };
		const since = new Date(Date.now() - days * 86_400_000);
		const items = (await News.find({
			status: "published",
			postedAt: { $gte: since },
		})
			.sort({ postedAt: -1 })
			.limit(50)
			.lean()) as unknown as NewsItem[];

		return {
			content: [
				{
					type: "text",
					text: JSON.stringify(
						items.map((n) => ({
							title: n.title,
							summary: n.summary,
							sourceName: n.sourceName,
							sourceUrl: appendRef(n.sourceUrl),
							topics: n.topics,
							postedAt: n.postedAt.toISOString(),
						})),
						null,
						2
					),
				},
			],
		};
	}

	return {
		content: [{ type: "text", text: `Unknown tool: ${name}` }],
		isError: true,
	};
});

async function main() {
	const transport = new StdioServerTransport();
	await server.connect(transport);
}

main().catch(console.error);
