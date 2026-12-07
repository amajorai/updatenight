import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { IconX } from "@tabler/icons-react";
import { DiscoveryView } from "@/components/discovery";
import type { DiscoveryData, DiscoveryEntry } from "@/components/discovery";
import { PreviewProvider } from "@/components/entry-preview-dialog";
import { PageHeader } from "@/components/page-header";

const fetchToolsDiscovery = createServerFn({ method: "GET" })
	.inputValidator((data: { category?: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Entry, Brand } = await import("@updatenight/db");
		await connectMongo();

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const buildBrandMap = async (entries: any[]) => {
			const brandIds = [...new Set(entries.map((e) => e.brandId?.toString()).filter(Boolean))];
			if (!brandIds.length) return new Map();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const brands = await Brand.find({ _id: { $in: brandIds } }).lean() as any[];
			return new Map(brands.map((b) => [b._id.toString(), { name: b.name, slug: b.slug, logo: b.logo }]));
		};

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const mapItem = (e: any, brandMap: Map<string, { name: string; slug: string; logo?: string }>): DiscoveryEntry => ({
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
			brand: e.brandId ? (brandMap.get(e.brandId.toString()) ?? null) : null,
		});

		if (data.category) {
			const rawFiltered = await Entry.find({
				kind: "tool",
				status: "published",
				categories: data.category,
			})
				.sort({ publishedAt: -1 })
				.lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const brandMap = await buildBrandMap(rawFiltered as any[]);
			return {
				newItems: [],
				featuredItems: [],
				categories: [],
				filteredCategory: data.category,
				// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
				filteredItems: (rawFiltered as any[]).map((e) => mapItem(e, brandMap)),
			} satisfies DiscoveryData;
		}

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
		const brandMap = await buildBrandMap([...rawAll as any[], ...rawFeatured as any[]]);
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const allItems = (rawAll as any[]).map((e) => mapItem(e, brandMap));
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const featuredItems = (rawFeatured as any[]).map((e) => mapItem(e, brandMap));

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

export const Route = createFileRoute("/tools/")({
	validateSearch: (s: Record<string, unknown>) => ({
		category: s.category as string | undefined,
	}),
	loaderDeps: ({ search }) => ({ category: search.category }),
	loader: ({ deps }) => fetchToolsDiscovery({ data: { category: deps.category } }),
	head: () => ({
		meta: [
			{ title: "Tools — Update Night" },
			{
				name: "description",
				content:
					"Browse and discover tools for developers: frameworks, SDKs, libraries, and APIs.",
			},
		],
	}),
	component: ToolsPage,
});

function ToolsPage() {
	const data = Route.useLoaderData();
	const { category } = Route.useSearch();

	return (
		<PreviewProvider>
			<div className="container mx-auto max-w-6xl px-4 py-8">
				<PageHeader
					className="mb-8"
					subtitle="Browse tools for developers: frameworks, SDKs, libraries, and APIs."
					title="Tools"
				/>
				{category && data.filteredItems ? (
					<>
						<div className="mb-6 flex items-center gap-3">
							<h2 className="font-semibold text-lg text-foreground">{category}</h2>
							<Link
								className="flex items-center gap-1 text-foreground/40 text-xs hover:text-foreground transition-colors"
								to="/tools/"
							>
								<IconX className="size-3" />
								Clear
							</Link>
						</div>
						{data.filteredItems.length === 0 ? (
							<p className="text-sm text-foreground/40">No tools found in this category.</p>
						) : (
							<div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
								{data.filteredItems.map((entry) => (
									<div className="group/card" key={entry._id}>
										<div className="relative mb-3 aspect-video overflow-hidden rounded-xl p-[3px] transition-colors group-hover/card:bg-foreground/10">
											<div className="relative h-full w-full overflow-hidden rounded-lg bg-foreground/5">
												<Link
													className="block h-full w-full"
													params={{ slug: entry.slug }}
													to="/tools/$slug"
												>
													{entry.ogImage ? (
														<img
															alt={entry.name}
															className="h-full w-full object-cover transition-transform duration-300 group-hover/card:scale-105"
															src={entry.ogImage}
														/>
													) : (
														<div className="flex h-full w-full items-center justify-center px-4 font-bold text-2xl text-foreground/20 text-center leading-tight">
															{entry.name}
														</div>
													)}
												</Link>
											</div>
										</div>
										<Link
											className="block"
											params={{ slug: entry.slug }}
											to="/tools/$slug"
										>
											<div className="truncate font-semibold text-base text-foreground transition-colors group-hover/card:text-foreground/70">
												{entry.name}
											</div>
											<div className="mt-1 line-clamp-2 text-foreground/50 text-sm leading-relaxed">
												{entry.tagline}
											</div>
										</Link>
									</div>
								))}
							</div>
						)}
					</>
				) : (
					<DiscoveryView
						data={data}
						emptyMessage="No tools are listed yet. Know one that belongs here?"
					/>
				)}
			</div>
		</PreviewProvider>
	);
}
