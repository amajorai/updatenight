import { Brand, connectMongo, Entry } from "@updatenight/db";
import type { Metadata } from "next";
import Image from "next/image";
import { PageHeader } from "@/src/components/page-header";

export const metadata: Metadata = {
	title: "Publishers — Update Night",
	description: "Companies and organizations behind the tools in our catalog.",
};

async function fetchPublishers() {
	await connectMongo();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const rawBrands = (await Brand.find().sort({ name: 1 }).lean()) as any[];
	const brandIds = rawBrands.map((b) => b._id);
	const counts = await Entry.aggregate([
		{ $match: { brandId: { $in: brandIds }, status: "published" } },
		{ $group: { _id: "$brandId", count: { $sum: 1 } } },
	]);
	const countMap = new Map(
		counts.map((c) => [c._id.toString(), c.count as number])
	);
	return rawBrands.map((b) => ({
		_id: b._id.toString(),
		name: b.name as string,
		slug: b.slug as string,
		logo: b.logo as string | undefined,
		description: b.description as string | undefined,
		verified: b.verified as boolean,
		entryCount: countMap.get(b._id.toString()) ?? 0,
	}));
}

export default async function PublishersPage() {
	const publishers = await fetchPublishers();

	return (
		<div className="container mx-auto max-w-4xl px-4 py-8">
			<PageHeader
				className="mb-8"
				subtitle="Companies and organizations behind the tools in our catalog."
				title="Publishers"
			/>
			{publishers.length === 0 ? (
				<p className="text-foreground/40 text-sm">No publishers yet.</p>
			) : (
				<div className="space-y-2">
					{publishers.map((publisher) => (
						<a
							className="flex items-center gap-3 rounded-md p-3 transition-colors hover:bg-foreground/5"
							href={`/publishers/${publisher.slug}`}
							key={publisher._id}
						>
							{publisher.logo ? (
								<Image
									alt={publisher.name}
									className="size-8 rounded-lg object-cover"
									height={32}
									src={publisher.logo}
									width={32}
								/>
							) : (
								<div className="flex size-8 items-center justify-center rounded-lg bg-foreground/10 font-semibold text-foreground/50 text-sm">
									{publisher.name[0]}
								</div>
							)}
							<div className="flex-1">
								<div className="font-medium text-foreground text-sm">
									{publisher.name}
								</div>
								{publisher.description && (
									<div className="line-clamp-1 text-foreground/50 text-xs">
										{publisher.description}
									</div>
								)}
							</div>
							{publisher.entryCount > 0 && (
								<span className="text-foreground/40 text-xs">
									{publisher.entryCount}{" "}
									{publisher.entryCount === 1 ? "entry" : "entries"}
								</span>
							)}
						</a>
					))}
				</div>
			)}
		</div>
	);
}
