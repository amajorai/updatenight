import { IconCheck, IconWorld } from "@tabler/icons-react";
import { Brand, connectMongo, Entry } from "@updatenight/db";
import { EntryCard } from "@updatenight/ui/components/entry-card";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { cache } from "react";

const PROTOCOL_RE = /^https?:\/\//;

interface Props {
	params: Promise<{ slug: string }>;
}

const fetchBrand = cache(async function fetchBrand(slug: string) {
	await connectMongo();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const rawBrand = (await Brand.findOne({ slug }).lean()) as any;
	if (!rawBrand) {
		return null;
	}
	const entries = await Entry.find({
		brandId: rawBrand._id,
		status: "published",
	})
		.sort({ publishedAt: -1 })
		.lean();
	return {
		brand: {
			_id: rawBrand._id.toString(),
			name: rawBrand.name as string,
			slug: rawBrand.slug as string,
			logo: rawBrand.logo as string | undefined,
			website: rawBrand.website as string | undefined,
			description: rawBrand.description as string | undefined,
			verified: rawBrand.verified as boolean,
		},
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		entries: (entries as any[]).map((e) => ({
			_id: e._id.toString(),
			kind: e.kind,
			slug: e.slug,
			name: e.name,
			tagline: e.tagline,
			pricing: e.pricing,
			categories: e.categories,
			ogImage: e.ogImage,
			screenshots: e.screenshots ?? [],
			sponsored: e.sponsored,
			featured: e.featured,
		})),
	};
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { slug } = await params;
	const data = await fetchBrand(slug);
	if (!data) {
		return {};
	}
	return {
		title: `${data.brand.name} — Update Night`,
		description: `Tools and projects by ${data.brand.name}`,
	};
}

export default async function BrandPage({ params }: Props) {
	const { slug } = await params;
	const data = await fetchBrand(slug);
	if (!data) {
		notFound();
	}

	const { brand, entries } = data;

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<div className="mb-8 flex items-start gap-4">
				{brand.logo && (
					<Image
						alt={brand.name}
						className="size-16 rounded-xl object-cover"
						height={64}
						src={brand.logo}
						width={64}
					/>
				)}
				<div className="flex-1">
					<div className="flex items-center gap-2">
						<h1 className="font-semibold text-2xl text-foreground">
							{brand.name}
						</h1>
						{brand.verified && (
							<span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary text-xs">
								<IconCheck className="size-3" />
								Verified
							</span>
						)}
					</div>
					{brand.description && (
						<p className="mt-1 text-foreground/60 text-sm">
							{brand.description}
						</p>
					)}
					{brand.website && (
						<a
							className="mt-2 inline-flex items-center gap-1 text-foreground/50 text-xs transition-colors hover:text-foreground"
							href={
								brand.website.startsWith("http")
									? brand.website
									: `https://${brand.website}`
							}
							rel="noopener noreferrer"
							target="_blank"
						>
							<IconWorld className="size-3" />
							{brand.website.replace(PROTOCOL_RE, "")}
						</a>
					)}
				</div>
			</div>

			{entries.length === 0 ? (
				<p className="text-foreground/40 text-sm">No published entries yet.</p>
			) : (
				<div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
					{entries.map((entry) => (
						<EntryCard entry={entry} key={entry._id} />
					))}
				</div>
			)}
		</div>
	);
}
