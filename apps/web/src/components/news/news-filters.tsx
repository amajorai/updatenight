import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { NEWS_CATEGORY_LABELS } from "@/src/lib/news";

export interface NewsCategoryCount {
	count: number;
	name: string;
}

/** Address of the news page for a category and a page number. */
export function newsHref(category?: string, page = 1): string {
	const params = new URLSearchParams();
	if (category) {
		params.set("category", category);
	}
	if (page > 1) {
		params.set("page", String(page));
	}
	const query = params.toString();
	return query ? `/news?${query}` : "/news";
}

const PILL =
	"inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

/** One pill per kind of story; the row scrolls sideways on a phone. */
export function NewsFilters({
	active,
	categories,
	total,
}: {
	active?: string;
	categories: NewsCategoryCount[];
	total: number;
}) {
	const pills = [
		{ count: total, href: newsHref(), label: "All", on: !active },
		...categories
			.filter((c) => NEWS_CATEGORY_LABELS[c.name])
			// "Other" is the catch-all, so it goes last however many it holds.
			.sort((a, b) => Number(a.name === "other") - Number(b.name === "other"))
			.map((c) => ({
				count: c.count,
				href: newsHref(c.name),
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
							pill.on ? "text-background/60" : "text-foreground/35"
						)}
					>
						{pill.count.toLocaleString("en-SG")}
					</span>
				</Link>
			))}
		</nav>
	);
}

/** Newer and older links under the grid. */
export function NewsPager({
	category,
	page,
	pages,
}: {
	category?: string;
	page: number;
	pages: number;
}) {
	if (pages <= 1) {
		return null;
	}
	const link = cn(PILL, "bg-frame text-foreground hover:bg-frame-hover");
	return (
		<nav
			aria-label="More news"
			className="mt-12 flex items-center justify-center gap-3"
		>
			{page > 1 && (
				<Link className={link} href={newsHref(category, page - 1)}>
					Newer
				</Link>
			)}
			<span className="text-[13.5px] text-foreground/45 tabular-nums">
				Page {page} of {pages}
			</span>
			{page < pages && (
				<Link className={link} href={newsHref(category, page + 1)}>
					Older
				</Link>
			)}
		</nav>
	);
}
