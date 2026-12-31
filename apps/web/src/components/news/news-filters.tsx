import type { ItemOrigin } from "@updatenight/types/origin";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import type { ReactNode } from "react";
import { PILL } from "@/src/components/gallery/gallery-classes";
import { CuratorAvatar, ORIGIN_LABELS } from "@/src/components/origin-mark";
import { NEWS_CATEGORY_LABELS } from "@/src/lib/news";

export interface NewsCategoryCount {
	count: number;
	name: string;
}

/** Address of the news page for a category, a page number and an origin. */
export function newsHref(
	category?: string,
	page = 1,
	origin?: ItemOrigin
): string {
	const params = new URLSearchParams();
	if (category) {
		params.set("category", category);
	}
	if (origin) {
		params.set("origin", origin);
	}
	if (page > 1) {
		params.set("page", String(page));
	}
	const query = params.toString();
	return query ? `/news?${query}` : "/news";
}

/** One pill per kind of story; the row scrolls sideways on a phone. */
export function NewsFilters({
	active,
	categories,
	origin,
	total,
}: {
	active?: string;
	categories: NewsCategoryCount[];
	/** The chosen origin: the category pills keep it. */
	origin?: ItemOrigin;
	total: number;
}) {
	// The chosen kind stays in the row when it has no news here, so the reader
	// still sees what is filtered.
	const kinds =
		active && !categories.some((c) => c.name === active)
			? [...categories, { count: 0, name: active }]
			: categories;
	const pills = [
		{
			count: total,
			href: newsHref(undefined, 1, origin),
			label: "All",
			on: !active,
		},
		...kinds
			.filter((c) => NEWS_CATEGORY_LABELS[c.name])
			// "Other" is the catch-all, so it goes last however many it holds.
			.sort((a, b) => Number(a.name === "other") - Number(b.name === "other"))
			.map((c) => ({
				count: c.count,
				href: newsHref(c.name, 1, origin),
				label: NEWS_CATEGORY_LABELS[c.name],
				on: active === c.name,
			})),
	];
	return (
		<nav
			aria-label="Kinds of news"
			className="-mx-4 mb-8 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
		>
			{pills.map((pill) => (
				<Link
					aria-current={pill.on ? "page" : undefined}
					className={cn(
						PILL,
						pill.on
							? "bg-foreground text-background"
							: "bg-frame text-foreground/70 hover:bg-frame-hover hover:text-foreground"
					)}
					href={pill.href}
					key={pill.label}
				>
					{pill.label}
					<span
						className={cn(
							"tabular-nums",
							pill.on ? "text-background/70" : "text-foreground/60"
						)}
					>
						{pill.count.toLocaleString("en-SG")}
					</span>
				</Link>
			))}
		</nav>
	);
}

/**
 * Which news: everything, or only what the curator shared. A small segmented
 * control beside the page title; the choice is in the address, and the
 * chosen category stays.
 */
export function NewsOriginSwitch({
	category,
	origin,
}: {
	category?: string;
	origin?: ItemOrigin;
}) {
	const options: {
		icon?: ReactNode;
		label: string;
		title?: string;
		value?: ItemOrigin;
	}[] = [
		{ label: "All" },
		{
			icon: <CuratorAvatar className="size-4" />,
			label: "Curated",
			title: ORIGIN_LABELS.curated,
			value: "curated",
		},
	];
	return (
		<nav
			aria-label="Who found the news"
			className="inline-flex h-9 items-center gap-0.5 rounded-full bg-frame p-0.5"
		>
			{options.map((option) => {
				const on = option.value === origin;
				return (
					<Link
						aria-current={on ? "page" : undefined}
						className={cn(
							"inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
							option.value === "curated" && "pl-1.5",
							on
								? "bg-background font-medium text-foreground shadow-sm"
								: "text-foreground/60 hover:text-foreground"
						)}
						href={newsHref(category, 1, option.value)}
						key={option.label}
						title={option.title}
					>
						{option.icon}
						{option.label}
					</Link>
				);
			})}
		</nav>
	);
}
