import { IconX } from "@tabler/icons-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PageHeader } from "@/src/components/page-header";

export const metadata: Metadata = {
	title: "MCP Servers — Update Night",
	description:
		"Browse and discover MCP servers and Model Context Protocol integrations for AI agents.",
};

interface DiscoveryEntry {
	_id: string;
	brand?: { name: string; slug: string; logo?: string } | null;
	categories: string[];
	featured: boolean;
	name: string;
	ogImage?: string;
	pricing: string;
	slug: string;
	sponsored: boolean;
	tagline: string;
}

interface DiscoveryData {
	categories: { name: string; items: DiscoveryEntry[] }[];
	featuredItems: DiscoveryEntry[];
	filteredCategory?: string;
	filteredItems?: DiscoveryEntry[];
	newItems: DiscoveryEntry[];
}

// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
type MongoLean = any;

async function buildBrandMap(entries: MongoLean[]) {
	const { Brand } = await import("@updatenight/db");
	const brandIds = [
		...new Set(entries.map((e) => e.brandId?.toString()).filter(Boolean)),
	];
	if (!brandIds.length) {
		return new Map<string, { name: string; slug: string; logo?: string }>();
	}
	const brands = (await Brand.find({
		_id: { $in: brandIds },
	}).lean()) as MongoLean[];
	return new Map<string, { name: string; slug: string; logo?: string }>(
		brands.map((b) => [
			b._id.toString(),
			{ name: b.name, slug: b.slug, logo: b.logo },
		])
	);
}

function mapItem(
	e: MongoLean,
	brandMap: Map<string, { name: string; slug: string; logo?: string }>
): DiscoveryEntry {
	return {
		_id: e._id.toString(),
		slug: e.slug,
		name: e.name,
		tagline: e.tagline,
		pricing: e.pricing,
		categories: e.categories,
		ogImage: e.ogImage,
		sponsored: e.sponsored,
		featured: e.featured,
		brand: e.brandId ? (brandMap.get(e.brandId.toString()) ?? null) : null,
	};
}

async function fetchMcpDiscovery(category?: string): Promise<DiscoveryData> {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();

	if (category) {
		const rawFiltered = (await Entry.find({
			kind: "mcp",
			status: "published",
			categories: category,
		})
			.sort({ publishedAt: -1 })
			.lean()) as MongoLean[];

		const brandMap = await buildBrandMap(rawFiltered);
		return {
			newItems: [],
			featuredItems: [],
			categories: [],
			filteredCategory: category,
			filteredItems: rawFiltered.map((e) => mapItem(e, brandMap)),
		};
	}

	const [rawAll, rawFeatured] = (await Promise.all([
		Entry.find({ kind: "mcp", status: "published" })
			.sort({ publishedAt: -1 })
			.limit(200)
			.lean(),
		Entry.find({ kind: "mcp", status: "published", featured: true })
			.sort({ publishedAt: -1 })
			.limit(8)
			.lean(),
	])) as [MongoLean[], MongoLean[]];

	const brandMap = await buildBrandMap([...rawAll, ...rawFeatured]);
	const allItems = rawAll.map((e) => mapItem(e, brandMap));
	const featuredItems = rawFeatured.map((e) => mapItem(e, brandMap));

	const catMap = new Map<string, DiscoveryEntry[]>();
	for (const item of allItems) {
		for (const cat of item.categories) {
			if (!catMap.has(cat)) {
				catMap.set(cat, []);
			}
			const arr = catMap.get(cat) as DiscoveryEntry[];
			if (arr.length < 12) {
				arr.push(item);
			}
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
	};
}

function EntryCard({ entry }: { entry: DiscoveryEntry }) {
	return (
		<div className="group/card">
			<div className="relative mb-3 aspect-video overflow-hidden rounded-xl p-[3px] transition-colors group-hover/card:bg-foreground/10">
				<div className="relative h-full w-full overflow-hidden rounded-lg bg-foreground/5">
					<Link className="block h-full w-full" href={`/mcp/${entry.slug}`}>
						{entry.ogImage ? (
							<Image
								alt={entry.name}
								className="h-full w-full object-cover transition-transform duration-300 group-hover/card:scale-105"
								fill
								src={entry.ogImage}
							/>
						) : (
							<div className="flex h-full w-full items-center justify-center px-4 text-center font-bold text-2xl text-foreground/20 leading-tight">
								{entry.name}
							</div>
						)}
					</Link>
				</div>
			</div>
			<Link className="block" href={`/mcp/${entry.slug}`}>
				<div className="truncate font-semibold text-base text-foreground transition-colors group-hover/card:text-foreground/70">
					{entry.name}
				</div>
				<div className="mt-1 line-clamp-2 text-foreground/50 text-sm leading-relaxed">
					{entry.tagline}
				</div>
			</Link>
		</div>
	);
}

function EntryGrid({ items }: { items: DiscoveryEntry[] }) {
	return (
		<div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
			{items.map((entry) => (
				<EntryCard entry={entry} key={entry._id} />
			))}
		</div>
	);
}

function DiscoverySection({ data }: { data: DiscoveryData }) {
	const { newItems, featuredItems, categories } = data;

	if (newItems.length === 0 && featuredItems.length === 0) {
		return (
			<div className="py-16 text-center text-foreground/40 text-sm">
				No MCP servers yet. Check back soon.
			</div>
		);
	}

	return (
		<div className="space-y-10">
			{featuredItems.length > 0 && (
				<section>
					<h2 className="mb-4 font-semibold text-base text-foreground">
						Editor&apos;s Picks
					</h2>
					<EntryGrid items={featuredItems} />
				</section>
			)}
			{newItems.length > 0 && (
				<section>
					<h2 className="mb-4 font-semibold text-base text-foreground">
						Latest Additions
					</h2>
					<EntryGrid items={newItems} />
				</section>
			)}
			{categories.map((cat) => (
				<section key={cat.name}>
					<h2 className="mb-4 font-semibold text-base text-foreground">
						{cat.name}
					</h2>
					<EntryGrid items={cat.items} />
				</section>
			))}
		</div>
	);
}

export default async function McpPage({
	searchParams,
}: {
	searchParams: Promise<{ category?: string }>;
}) {
	const { category } = await searchParams;
	const data = await fetchMcpDiscovery(category);

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<PageHeader
				className="mb-8"
				subtitle="Browse MCP servers and Model Context Protocol integrations for AI agents."
				title="MCP Servers"
			/>
			{category && data.filteredItems ? (
				<>
					<div className="mb-6 flex items-center gap-3">
						<h2 className="font-semibold text-foreground text-lg">
							{category}
						</h2>
						<Link
							className="flex items-center gap-1 text-foreground/40 text-xs transition-colors hover:text-foreground"
							href="/mcp"
						>
							<IconX className="size-3" />
							Clear
						</Link>
					</div>
					{data.filteredItems.length === 0 ? (
						<p className="text-foreground/40 text-sm">
							No MCP servers found in this category.
						</p>
					) : (
						<EntryGrid items={data.filteredItems} />
					)}
				</>
			) : (
				<DiscoverySection data={data} />
			)}
		</div>
	);
}
