import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { DiscoveryView } from "@/components/discovery";
import type { DiscoveryData, DiscoveryEntry } from "@/components/discovery";
import { PageHeader } from "@/components/page-header";

const fetchMcpDiscovery = createServerFn({ method: "GET" }).handler(async () => {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();

	const [rawAll, rawFeatured] = await Promise.all([
		Entry.find({ kind: "mcp", status: "published" })
			.sort({ publishedAt: -1 })
			.limit(200)
			.lean(),
		Entry.find({ kind: "mcp", status: "published", featured: true })
			.sort({ publishedAt: -1 })
			.limit(8)
			.lean(),
	]);

	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const mapItem = (e: any): DiscoveryEntry => ({
		_id: e._id.toString(),
		kind: "mcp",
		slug: e.slug,
		name: e.name,
		tagline: e.tagline,
		pricing: e.pricing,
		categories: e.categories,
		ogImage: e.ogImage,
		sponsored: e.sponsored,
		featured: e.featured,
	});

	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const allItems = (rawAll as any[]).map(mapItem);
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const featuredItems = (rawFeatured as any[]).map(mapItem);

	const catMap = new Map<string, DiscoveryEntry[]>();
	for (const item of allItems) {
		for (const cat of item.categories) {
			if (!catMap.has(cat)) catMap.set(cat, []);
			const arr = catMap.get(cat)!;
			if (arr.length < 12) arr.push(item);
		}
	}

	const categories = [...catMap.entries()]
		.sort((a, b) => b[1].length - a[1].length)
		.slice(0, 8)
		.map(([name, items]) => ({ name, items }));

	return {
		newItems: allItems.slice(0, 16),
		featuredItems,
		categories,
	} satisfies DiscoveryData;
});

export const Route = createFileRoute("/mcp/")({
	loader: () => fetchMcpDiscovery(),
	head: () => ({
		meta: [
			{ title: "MCP Servers Directory — Update Night" },
			{
				name: "description",
				content:
					"The MCP server directory. Model Context Protocol integrations for AI agents.",
			},
		],
	}),
	component: McpPage,
});

function McpPage() {
	const data = Route.useLoaderData();

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<PageHeader
				className="mb-8"
				subtitle="The directory of MCP servers and protocol integrations."
				title="MCP Servers"
			/>
			<DiscoveryView
				data={data}
				emptyMessage="No MCP servers yet. Check back soon."
			/>
		</div>
	);
}
