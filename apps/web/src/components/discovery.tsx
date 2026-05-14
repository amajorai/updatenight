import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { EntryKind, PricingTier } from "@updatenight/types";

export type DiscoveryEntry = {
	_id: string;
	kind: EntryKind;
	slug: string;
	name: string;
	tagline: string;
	pricing: PricingTier;
	categories: string[];
	ogImage?: string;
	sponsored: boolean;
	featured: boolean;
};

export type DiscoveryCategory = {
	name: string;
	items: DiscoveryEntry[];
};

export type DiscoveryData = {
	newItems: DiscoveryEntry[];
	featuredItems: DiscoveryEntry[];
	categories: DiscoveryCategory[];
};

export function DiscoveryCard({ entry }: { entry: DiscoveryEntry }) {
	return (
		<Link
			className="group w-48 flex-shrink-0"
			params={{ slug: entry.slug }}
			to={`/${entry.kind}s/$slug` as "/tools/$slug"}
		>
			<div className="relative mb-2.5 aspect-video overflow-hidden rounded-lg bg-foreground/5">
				{entry.ogImage ? (
					<img
						alt={entry.name}
						className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
						height={108}
						src={entry.ogImage}
						width={192}
					/>
				) : (
					<div className="flex h-full w-full items-center justify-center font-bold text-4xl text-foreground/10">
						{entry.name[0]}
					</div>
				)}
				{entry.sponsored && (
					<div className="absolute left-2 top-2 rounded bg-[#F5C518]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#F5C518] ring-1 ring-[#F5C518]/30">
						Sponsored
					</div>
				)}
				{!entry.sponsored && entry.featured && (
					<div className="absolute left-2 top-2 rounded bg-[#F5C518] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-black">
						Pick
					</div>
				)}
			</div>
			<div className="truncate font-medium text-sm text-foreground transition-colors group-hover:text-[#F5C518]">
				{entry.name}
			</div>
			<div className="mt-0.5 line-clamp-1 text-foreground/50 text-xs">
				{entry.tagline}
			</div>
		</Link>
	);
}

export function DiscoveryRow({
	title,
	items,
	href,
	badge,
	badgeVariant = "yellow",
}: {
	title: string;
	items: DiscoveryEntry[];
	href?: string;
	badge?: string;
	badgeVariant?: "yellow" | "new" | "category";
}) {
	if (!items.length) return null;

	const badgeClass =
		badgeVariant === "yellow"
			? "bg-[#F5C518] text-black"
			: badgeVariant === "new"
				? "bg-emerald-500 text-white"
				: "bg-foreground/10 text-foreground/70";

	return (
		<section className="mb-10">
			<div className="mb-4 flex items-center gap-2.5">
				{badge && (
					<span
						className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${badgeClass}`}
					>
						{badge}
					</span>
				)}
				<h2 className="font-semibold text-base text-foreground">{title}</h2>
				{href && (
					<Link
						className="ml-auto flex items-center gap-0.5 text-[#F5C518] text-xs hover:underline"
						to={href as "/tools"}
					>
						View all <ChevronRight className="h-3 w-3" />
					</Link>
				)}
			</div>
			<div
				className="flex gap-4 overflow-x-auto pb-3"
				style={{ scrollbarWidth: "none" }}
			>
				{items.map((e) => (
					<DiscoveryCard entry={e} key={e._id} />
				))}
			</div>
		</section>
	);
}

export function DiscoveryView({
	data,
	emptyMessage,
}: {
	data: DiscoveryData;
	emptyMessage: string;
}) {
	const { newItems, featuredItems, categories } = data;

	if (newItems.length === 0 && featuredItems.length === 0) {
		return (
			<div className="py-16 text-center text-sm text-foreground/40">
				{emptyMessage}
			</div>
		);
	}

	return (
		<>
			{featuredItems.length > 0 && (
				<DiscoveryRow
					badge="Featured"
					badgeVariant="yellow"
					items={featuredItems}
					title="Editor's Picks"
				/>
			)}
			<DiscoveryRow
				badge="New"
				badgeVariant="new"
				items={newItems}
				title="Latest Additions"
			/>
			{categories.map((cat) => (
				<DiscoveryRow
					badgeVariant="category"
					items={cat.items}
					key={cat.name}
					title={cat.name}
				/>
			))}
		</>
	);
}
