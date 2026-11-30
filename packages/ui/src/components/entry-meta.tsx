import type { ComponentType } from "react";

export interface EntryMetaEntry {
	brand?: { _id: string; name: string; slug: string; logo?: string } | null;
	priceEstimate?: string;
	publishedAt?: string;
	uniqueViewCount?: number;
	updatedAt?: string;
	viewCount?: number;
}

interface BrandLogoProps {
	alt: string;
	className: string;
	height: number;
	src: string;
	width: number;
}

/** The 16 px brand logo; a plain img by default (apps/web passes next/image). */
export type BrandLogoComponent = ComponentType<BrandLogoProps>;

const DAY_MS = 24 * 60 * 60 * 1000;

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
	return Math.abs(new Date(a).getTime() - new Date(b).getTime()) > 30 * DAY_MS;
}

function PlainBrandLogo({
	alt,
	className,
	height,
	src,
	width,
}: BrandLogoProps) {
	return (
		<img
			alt={alt}
			className={className}
			height={height}
			src={src}
			width={width}
		/>
	);
}

/**
 * The small line under an entry title: brand, added and updated month, price
 * and, when `showViews` is set, the view counts.
 */
export function EntryMeta({
	brandBasePath,
	entry,
	logoComponent: BrandLogo = PlainBrandLogo,
	showViews = false,
}: {
	/** Where a brand page lives: "/publishers" in apps/web, "/brands" in apps/web-tanstack. */
	brandBasePath: string;
	entry: EntryMetaEntry;
	logoComponent?: BrandLogoComponent;
	showViews?: boolean;
}) {
	const { brand, publishedAt, updatedAt, priceEstimate } = entry;
	const viewCount = showViews ? (entry.viewCount ?? 0) : 0;
	const uniqueViewCount = showViews ? (entry.uniqueViewCount ?? 0) : 0;
	if (!(brand || publishedAt || priceEstimate || viewCount > 0)) {
		return null;
	}

	return (
		<div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-foreground/50 text-xs">
			{brand && (
				<a
					className="flex items-center gap-1.5 transition-colors hover:text-foreground"
					href={`${brandBasePath}/${brand.slug}`}
				>
					{brand.logo && (
						<BrandLogo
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
			{viewCount > 0 && <span>{formatViews(viewCount)} views</span>}
			{uniqueViewCount > 0 && (
				<span>{formatViews(uniqueViewCount)} unique</span>
			)}
		</div>
	);
}
