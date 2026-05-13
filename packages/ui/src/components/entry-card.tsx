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
		| "sponsored"
		| "featured"
	>;
	href?: string;
}

export function EntryCard({ entry, className, href }: EntryCardProps) {
	const cardHref = href ?? `/${entry.kind}s/${entry.slug}`;
	return (
		<a
			className={cn(
				"group block rounded-md bg-foreground/5 p-4 transition-colors hover:bg-foreground/8",
				entry.sponsored && "ring-1 ring-[#F5C518]/40",
				className
			)}
			href={cardHref}
		>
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
		</a>
	);
}
