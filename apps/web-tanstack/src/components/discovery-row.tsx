import { Link } from "@tanstack/react-router";
import { Badge } from "@updatenight/ui/components/badge";
import { LoopCarousel } from "@updatenight/ui/components/loop-carousel";
import { ChevronRight } from "lucide-react";
import { DiscoveryCard, GridCard, ListItem } from "@/components/discovery-cards";
import type { DiscoveryEntry, ViewMode } from "@/components/discovery-types";

export function DiscoveryRow({
	title,
	items,
	href,
	badge,
	badgeVariant = "brand",
	viewMode = "carousel",
	ranked = false,
}: {
	title: string;
	items: DiscoveryEntry[];
	href?: string;
	badge?: string;
	badgeVariant?: "brand" | "new" | "category";
	viewMode?: ViewMode;
	ranked?: boolean;
}) {
	if (!items.length) return null;

	const badgeVariantMap = {
		brand: "brand",
		new: "secondary",
		category: "outline",
	} as const;

	const header = (
		<div className="mb-4 flex items-center gap-2.5">
			{badge && (
				<Badge
					className="rounded border border-white/20 bg-white/10 text-[10px] uppercase tracking-wide backdrop-blur-md"
					variant={badgeVariantMap[badgeVariant]}
				>
					{badge}
				</Badge>
			)}
			<h2 className="font-semibold text-base text-foreground">{title}</h2>
			{href && (
				<Link
					className="ml-auto flex items-center gap-0.5 text-foreground/50 text-xs hover:text-foreground hover:underline"
					to={href as "/tools"}
				>
					View all <ChevronRight className="h-3 w-3" />
				</Link>
			)}
		</div>
	);

	if (viewMode === "grid") {
		return (
			<section className="mb-10">
				{header}
				<div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
					{items.map((e) => (
						<GridCard entry={e} key={e._id} />
					))}
				</div>
			</section>
		);
	}

	if (viewMode === "list") {
		return (
			<section className="mb-10">
				<div className="mx-auto max-w-2xl">
					{header}
					<div className="divide-y divide-border/30">
						{items.map((e) => (
							<ListItem entry={e} key={e._id} />
						))}
					</div>
				</div>
			</section>
		);
	}

	if (viewMode === "masonry") {
		return (
			<section className="mb-10">
				{header}
				<div className="columns-2 gap-5 sm:columns-3 md:columns-4">
					{items.map((e) => (
						<div className="mb-5 break-inside-avoid" key={e._id}>
							<GridCard entry={e} tall />
						</div>
					))}
				</div>
			</section>
		);
	}

	// carousel (default)
	return (
		<section className="group/row relative mb-10">
			{header}
			<LoopCarousel
				itemClassName="shrink-0"
				items={items}
				renderItem={(e, i) => (
					<DiscoveryCard entry={e} rank={ranked ? i + 1 : undefined} />
				)}
			/>
		</section>
	);
}
