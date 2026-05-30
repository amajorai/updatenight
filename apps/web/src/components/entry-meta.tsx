import Image from "next/image";

interface EntryMetaProps {
	entry: {
		brand?: { _id: string; name: string; slug: string; logo?: string } | null;
		publishedAt?: string;
		updatedAt?: string;
		priceEstimate?: string;
		uniqueViewCount?: number;
		viewCount?: number;
	};
}

function formatMonthYear(iso: string): string {
	const d = new Date(iso);
	return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function formatViews(count: number): string {
	if (count >= 1000) {
		return `${(count / 1000).toFixed(count >= 10_000 ? 0 : 1)}k`;
	}
	return String(count);
}

function isSignificantlyDifferent(a: string, b: string): boolean {
	return (
		Math.abs(new Date(a).getTime() - new Date(b).getTime()) >
		30 * 24 * 60 * 60 * 1000
	);
}

export function EntryMeta({ entry }: EntryMetaProps) {
	const { brand, publishedAt, updatedAt, priceEstimate, viewCount } = entry;
	const { uniqueViewCount } = entry;
	const hasViews = typeof viewCount === "number" && viewCount > 0;
	const hasUnique = typeof uniqueViewCount === "number" && uniqueViewCount > 0;
	const hasAny = brand ?? publishedAt ?? priceEstimate ?? hasViews;
	if (!hasAny) {
		return null;
	}

	return (
		<div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-foreground/50 text-xs">
			{brand && (
				<a
					className="flex items-center gap-1.5 transition-colors hover:text-foreground"
					href={`/publishers/${brand.slug}`}
				>
					{brand.logo && (
						<Image
							alt={brand.name}
							className="size-4 rounded-full object-cover"
							height={16}
							src={brand.logo}
							width={16}
						/>
					)}
					<span>{brand.name}</span>
				</a>
			)}
			{publishedAt && <span>Added {formatMonthYear(publishedAt)}</span>}
			{updatedAt &&
				publishedAt &&
				isSignificantlyDifferent(updatedAt, publishedAt) && (
					<span>Updated {formatMonthYear(updatedAt)}</span>
				)}
			{priceEstimate && <span>{priceEstimate}</span>}
			{hasViews && <span>{formatViews(viewCount)} views</span>}
			{hasUnique && <span>{formatViews(uniqueViewCount)} unique</span>}
		</div>
	);
}
