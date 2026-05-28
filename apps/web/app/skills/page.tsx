import { IconX } from "@tabler/icons-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { DiscoveryData, DiscoveryEntry } from "@/src/components/discovery";
import { DiscoveryView } from "@/src/components/discovery";
import { PageHeader } from "@/src/components/page-header";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Agent Skills — Update Night",
	description:
		"Browse and discover agent skills, reusable prompt packages, and agent components.",
};

interface ApiEntry {
	_id: string;
	brandId?: string;
	categories: string[];
	featured: boolean;
	kind: string;
	name: string;
	ogImage?: string;
	pricing: string;
	slug: string;
	sponsored: boolean;
	tagline: string;
}

interface ApiBrand {
	_id: string;
	logo?: string;
	name: string;
	slug: string;
}

async function fetchSkillsDiscovery(category?: string): Promise<DiscoveryData> {
	const [{ items: allEntries }, brands] = await Promise.all([
		serverFetch<{ items: ApiEntry[] }>("/api/entries?kind=skill&limit=200"),
		serverFetch<ApiBrand[]>("/api/brands"),
	]);

	const brandMap = new Map(
		brands.map((b) => [b._id, { name: b.name, slug: b.slug, logo: b.logo }])
	);

	const mapItem = (e: ApiEntry): DiscoveryEntry => ({
		_id: e._id.toString(),
		kind: "skill",
		slug: e.slug,
		name: e.name,
		tagline: e.tagline,
		// biome-ignore lint/suspicious/noExplicitAny: PricingTier from db
		pricing: e.pricing as any,
		categories: e.categories,
		ogImage: e.ogImage,
		sponsored: e.sponsored,
		featured: e.featured,
		brand: e.brandId ? (brandMap.get(e.brandId) ?? null) : null,
	});

	if (category) {
		const filteredItems = allEntries
			.filter((e) => e.categories.includes(category))
			.map(mapItem);
		return {
			newItems: [],
			featuredItems: [],
			categories: [],
			filteredCategory: category,
			filteredItems,
		} satisfies DiscoveryData;
	}

	const allItems = allEntries.map(mapItem);
	const featuredItems = allItems.filter((e) => e.featured).slice(0, 8);

	const catMap = new Map<string, DiscoveryEntry[]>();
	for (const item of allItems) {
		for (const cat of item.categories) {
			const arr = catMap.get(cat) ?? [];
			if (!catMap.has(cat)) {
				catMap.set(cat, arr);
			}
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
	} satisfies DiscoveryData;
}

export default async function SkillsPage({
	searchParams,
}: {
	searchParams: Promise<{ category?: string }>;
}) {
	const { category } = await searchParams;
	const data = await fetchSkillsDiscovery(category);

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<PageHeader
				className="mb-8"
				subtitle="Browse agent skills, reusable prompt packages, and agent components."
				title="Agent Skills"
			/>
			{category && data.filteredItems ? (
				<>
					<div className="mb-6 flex items-center gap-3">
						<h2 className="font-semibold text-foreground text-lg">
							{category}
						</h2>
						<Link
							className="flex items-center gap-1 text-foreground/40 text-xs transition-colors hover:text-foreground"
							href="/skills"
						>
							<IconX className="size-3" />
							Clear
						</Link>
					</div>
					{data.filteredItems.length === 0 ? (
						<p className="text-foreground/40 text-sm">
							No skills found in this category.
						</p>
					) : (
						<FilteredSkillsGrid items={data.filteredItems} />
					)}
				</>
			) : (
				<DiscoveryView
					data={data}
					emptyMessage="No skills yet. Check back soon."
				/>
			)}
		</div>
	);
}

function FilteredSkillsGrid({ items }: { items: DiscoveryEntry[] }) {
	return (
		<div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
			{items.map((entry) => (
				<div className="group/card" key={entry._id}>
					<div className="relative mb-3 aspect-video overflow-hidden rounded-xl p-[3px] transition-colors group-hover/card:bg-foreground/10">
						<div className="relative h-full w-full overflow-hidden rounded-lg bg-foreground/5">
							<Link
								className="block h-full w-full"
								href={`/skills/${entry.slug}`}
							>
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
					<Link className="block" href={`/skills/${entry.slug}`}>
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
	);
}
