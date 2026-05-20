import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { DiscoveryView } from "@/components/discovery";
import type { DiscoveryData, DiscoveryEntry } from "@/components/discovery";
import { PreviewProvider } from "@/components/entry-preview-dialog";
import { PageHeader } from "@/components/page-header";

const fetchToolsDiscovery = createServerFn({ method: "GET" }).handler(
	async () => {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();

		const [rawAll, rawFeatured] = await Promise.all([
			Entry.find({ kind: "tool", status: "published" })
				.sort({ publishedAt: -1 })
				.limit(200)
				.lean(),
			Entry.find({ kind: "tool", status: "published", featured: true })
				.sort({ publishedAt: -1 })
				.limit(8)
				.lean(),
		]);

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const mapItem = (e: any): DiscoveryEntry => ({
			_id: e._id.toString(),
			kind: "tool",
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
	},
);

export const Route = createFileRoute("/tools/")({
	loader: () => fetchToolsDiscovery(),
	head: () => ({
		meta: [
			{ title: "AI Tools Directory — Update Night" },
			{
				name: "description",
				content:
					"The AI tools directory. Browse frameworks, SDKs, libraries, and APIs for developers.",
			},
		],
	}),
	component: ToolsPage,
});

function ToolsPage() {
	const data = Route.useLoaderData();

	return (
		<PreviewProvider>
			<div className="container mx-auto max-w-6xl px-4 py-8">
				<PageHeader
					className="mb-8"
					subtitle="The directory of AI tools for developers."
					title="AI Tools"
				/>
				<DiscoveryView data={data} emptyMessage="No tools yet. Check back soon." />
			</div>
		</PreviewProvider>
	);
}
