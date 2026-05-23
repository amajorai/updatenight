import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";

const fetchBrands = createServerFn({ method: "GET" }).handler(async () => {
	const { connectMongo, Brand, Entry } = await import("@updatenight/db");
	await connectMongo();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const rawBrands = await Brand.find().sort({ name: 1 }).lean() as any[];
	const brandIds = rawBrands.map((b) => b._id);
	const counts = await Entry.aggregate([
		{ $match: { brandId: { $in: brandIds }, status: "published" } },
		{ $group: { _id: "$brandId", count: { $sum: 1 } } },
	]);
	const countMap = new Map(counts.map((c) => [c._id.toString(), c.count as number]));
	return rawBrands.map((b) => ({
		_id: b._id.toString(),
		name: b.name,
		slug: b.slug,
		logo: b.logo,
		description: b.description,
		verified: b.verified,
		entryCount: countMap.get(b._id.toString()) ?? 0,
	}));
});

export const Route = createFileRoute("/brands/")({
	loader: () => fetchBrands(),
	head: () => ({
		meta: [
			{ title: "Brands — Update Night" },
			{ name: "description", content: "Companies and organizations behind the tools in our catalog." },
		],
	}),
	component: BrandsPage,
});

function BrandsPage() {
	const brands = Route.useLoaderData();

	return (
		<div className="container mx-auto max-w-4xl px-4 py-8">
			<PageHeader
				className="mb-8"
				subtitle="Companies and organizations behind the tools in our catalog."
				title="Brands"
			/>
			{brands.length === 0 ? (
				<p className="text-foreground/40 text-sm">No brands yet.</p>
			) : (
				<div className="space-y-2">
					{brands.map((brand) => (
						<a
							className="flex items-center gap-3 rounded-md p-3 hover:bg-foreground/5 transition-colors"
							href={`/brands/${brand.slug}`}
							key={brand._id}
						>
							{brand.logo ? (
								<img
									alt={brand.name}
									className="size-8 rounded-lg object-cover"
									src={brand.logo}
								/>
							) : (
								<div className="flex size-8 items-center justify-center rounded-lg bg-foreground/10 font-semibold text-sm text-foreground/50">
									{brand.name[0]}
								</div>
							)}
							<div className="flex-1">
								<div className="font-medium text-foreground text-sm">{brand.name}</div>
								{brand.description && (
									<div className="line-clamp-1 text-foreground/50 text-xs">{brand.description}</div>
								)}
							</div>
							{brand.entryCount > 0 && (
								<span className="text-foreground/40 text-xs">{brand.entryCount} {brand.entryCount === 1 ? "entry" : "entries"}</span>
							)}
						</a>
					))}
				</div>
			)}
		</div>
	);
}
