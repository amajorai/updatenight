import type { Entry } from "@updatenight/types";
import { cn } from "../lib/utils";
import { PricingBadge } from "./pricing-badge";
import { Tag } from "./tag";

interface EntryCardProps {
	className?: string;
	entry: Pick<
		Entry,
		| "_id"
		| "kind"
		| "slug"
		| "name"
		| "tagline"
		| "pricing"
		| "categories"
		| "ogImage"
		| "screenshots"
		| "sponsored"
		| "featured"
	>;
	href?: string;
}

export function EntryCard({ entry, className, href }: EntryCardProps) {
	const cardHref = href ?? `/${entry.kind}s/${entry.slug}`;
	const baseImg = entry.ogImage ?? entry.screenshots?.[0];
	const hoverImg =
		entry.ogImage && entry.screenshots?.[0] ? entry.screenshots[0] : undefined;

	return (
		<a
			className={cn(
				"group block overflow-hidden rounded-md bg-foreground/5 transition-colors hover:bg-foreground/8",
				entry.sponsored && "ring-1 ring-[#F5C518]/40",
				className
			)}
			href={cardHref}
		>
			{baseImg && (
				<div className="relative aspect-video w-full overflow-hidden bg-foreground/5">
					<img
						alt={entry.name}
						className={cn(
							"absolute inset-0 h-full w-full object-cover",
							hoverImg &&
								"transition-opacity duration-300 group-hover:opacity-0"
						)}
						height={180}
						src={baseImg}
						width={320}
					/>
					{hoverImg && (
						<img
							alt={`${entry.name} screenshot`}
							className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100"
							height={180}
							src={hoverImg}
							width={320}
						/>
					)}
				</div>
			)}
			<div className="p-4">
				<div className="mb-2 flex items-start justify-between gap-2">
					<span className="font-medium text-foreground text-sm leading-tight transition-colors group-hover:text-[#F5C518]">
						{entry.name}
					</span>
					<PricingBadge pricing={entry.pricing} />
				</div>
				<p className="mb-3 line-clamp-2 text-foreground/60 text-xs leading-relaxed">
					{entry.tagline}
				</p>
				{entry.categories.length > 0 && (
					<div className="flex flex-wrap gap-1">
						{entry.categories.slice(0, 3).map((cat) => (
							<Tag key={cat} label={cat} />
						))}
					</div>
				)}
			</div>
		</a>
	);
}
