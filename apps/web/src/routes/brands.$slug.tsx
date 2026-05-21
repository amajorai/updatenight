import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { EntryCard } from "@updatenight/ui/components/entry-card";
import { IconCheck, IconWorld } from "@tabler/icons-react";

const fetchBrand = createServerFn({ method: "GET" })
	.inputValidator((data: { slug: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Brand, Entry } = await import("@updatenight/db");
		await connectMongo();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const rawBrand = await Brand.findOne({ slug: data.slug }).lean() as any;
		if (!rawBrand) return null;
		const entries = await Entry.find({
			brandId: rawBrand._id,
			status: "published",
		})
			.sort({ publishedAt: -1 })
			.lean();
		return {
			brand: {
				_id: rawBrand._id.toString(),
				name: rawBrand.name,
				slug: rawBrand.slug,
				logo: rawBrand.logo,
				website: rawBrand.website,
				description: rawBrand.description,
				verified: rawBrand.verified,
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

export const Route = createFileRoute("/brands/$slug")({
	loader: async ({ params }) => {
		const result = await fetchBrand({ data: { slug: params.slug } });
		if (!result) throw notFound();
		return result;
	},
	head: ({ loaderData }) => ({
		meta: loaderData
			? [
					{ title: `${loaderData.brand.name} — Update Night` },
					{ name: "description", content: `Tools and projects by ${loaderData.brand.name}` },
				]
			: [],
	}),
	component: BrandPage,
	notFoundComponent: () => (
		<div className="container mx-auto max-w-4xl px-4 py-16 text-sm text-foreground/50">
			Brand not found.
		</div>
	),
});

function BrandPage() {
	const { brand, entries } = Route.useLoaderData();

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<div className="mb-8 flex items-start gap-4">
				{brand.logo && (
					<img
						alt={brand.name}
						className="size-16 rounded-xl object-cover"
						src={brand.logo}
					/>
				)}
				<div className="flex-1">
					<div className="flex items-center gap-2">
						<h1 className="font-semibold text-2xl text-foreground">{brand.name}</h1>
						{brand.verified && (
							<span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary text-xs">
								<IconCheck className="size-3" />
								Verified
							</span>
						)}
					</div>
					{brand.description && (
						<p className="mt-1 text-foreground/60 text-sm">{brand.description}</p>
					)}
					{brand.website && (
						<a
							className="mt-2 inline-flex items-center gap-1 text-foreground/50 text-xs hover:text-foreground transition-colors"
							href={brand.website.startsWith("http") ? brand.website : `https://${brand.website}`}
							rel="noopener noreferrer"
							target="_blank"
						>
							<IconWorld className="size-3" />
							{brand.website.replace(/^https?:\/\//, "")}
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
