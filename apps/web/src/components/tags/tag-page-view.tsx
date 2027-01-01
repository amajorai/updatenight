import { tagPath } from "@updatenight/types/tags";
import Link from "next/link";
import type { ReactNode } from "react";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import {
	pillClass,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { NewsCard } from "@/src/components/news/news-card";
import { PageHeader } from "@/src/components/page-header";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { LANDING_GRID } from "@/src/components/seo/landing-pages";
import { toEntry } from "@/src/lib/directory-entries";
import { type TagPageData, tagCounts } from "@/src/lib/tag-page";

/** Everything that carries one tag: the tools first, then the news. */
export function TagPageView({
	data,
	follow,
}: {
	data: TagPageData;
	/** The Follow button of the tag. */
	follow?: ReactNode;
}) {
	const { entries, page, pages, stories, tag } = data;
	const pageHref = (to: number) =>
		to > 1 ? `${tagPath(tag)}?page=${to}` : tagPath(tag);
	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} pb-20`}>
			<PageHeader
				actions={follow}
				className="mb-8 pt-8 sm:pt-10"
				subtitle={`${tagCounts(data)} with this tag, newest first.`}
				title={<span className="break-words">{`#${tag}`}</span>}
			/>
			{entries.length > 0 && (
				<section aria-labelledby="tag-tools">
					<h2 className={`${SECTION_TITLE} mb-4`} id="tag-tools">
						Tools
					</h2>
					<div className={LANDING_GRID}>
						{entries.map((entry) => (
							<CatalogEntryCard
								entry={toEntry(entry)}
								headingLevel="h3"
								key={entry._id}
							/>
						))}
					</div>
				</section>
			)}
			{stories.length > 0 && (
				<section
					aria-labelledby="tag-news"
					className="mt-12 first-of-type:mt-0"
				>
					<h2 className={`${SECTION_TITLE} mb-4`} id="tag-news">
						News
					</h2>
					<div className={LANDING_GRID}>
						{stories.map((story) => (
							<NewsCard headingLevel="h3" key={story._id} story={story} />
						))}
					</div>
				</section>
			)}
			{pages > 1 && (
				<nav
					aria-label="Pages"
					className="mt-10 flex items-center justify-between gap-3"
				>
					{page > 1 ? (
						<Link className={pillClass(false)} href={pageHref(page - 1)}>
							Newer
						</Link>
					) : (
						<span />
					)}
					<span className="text-[13.5px] text-foreground/60 tabular-nums">
						{`Page ${page} of ${pages}`}
					</span>
					{page < pages ? (
						<Link className={pillClass(false)} href={pageHref(page + 1)}>
							Older
						</Link>
					) : (
						<span />
					)}
				</nav>
			)}
		</div>
	);
}
