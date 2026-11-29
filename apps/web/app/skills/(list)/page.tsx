import type { Metadata } from "next";
import type { DiscoveryData, DiscoveryEntry } from "@/src/components/discovery";
import { DiscoveryBrowser } from "@/src/components/discovery";
import { ListingError } from "@/src/components/listing-error";
import { ListShare } from "@/src/components/share/list-share";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Agent skills",
	description:
		"Browse and discover agent skills, reusable prompt packages, and agent components.",
};

const TITLE = "Skills";
const SUBTITLE =
	"Browse agent skills, reusable prompt packages, and agent components.";

interface ApiEntry {
	_id: string;
	brandId?: string;
	categories: string[];
	featured: boolean;
	kind: string;
	name: string;
	ogImage?: string;
	pricing: string;
	sharedAt?: string;
	slug: string;
	sponsored: boolean;
	tagline: string;
}

interface ApiBrand {
	_id: string;
	logo?: string;
	name: string;
	slug: string;
	verified?: boolean;
}

async function fetchSkillsDiscovery(category?: string): Promise<DiscoveryData> {
	const [{ items: allEntries }, brands] = await Promise.all([
		serverFetch<{ items: ApiEntry[] }>(
			"/api/entries?kind=skill&limit=200&withTotal=false"
		),
		serverFetch<ApiBrand[]>("/api/brands"),
	]);

	const brandMap = new Map(
		brands.map((b) => [
			b._id,
			{
				name: b.name,
				slug: b.slug,
				logo: b.logo,
				verified: b.verified,
			},
		])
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
		sharedAt: e.sharedAt,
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
	const data = await fetchSkillsDiscovery(category).catch(() => null);
	if (!data) {
		return <ListingError subtitle={SUBTITLE} title={TITLE} />;
	}

	return (
		<>
			<DiscoveryBrowser
				basePath="/skills"
				data={data}
				emptyMessage="No skills yet. Check back soon."
				itemLabel="skills"
				subtitle={SUBTITLE}
				title={TITLE}
			/>
			<ListShare path="/skills" title={TITLE} />
		</>
	);
}
