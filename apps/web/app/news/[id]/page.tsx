import { normalizeNewsTopics } from "@updatenight/types/tags";
import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { BackButton } from "@/src/components/back-button";
import { ItemActions } from "@/src/components/community/item-actions";
import { ItemReplies } from "@/src/components/community/thread/item-replies";
import { JsonLd } from "@/src/components/json-ld";
import { MediaGallery } from "@/src/components/media-gallery/media-gallery";
import { MetaParts } from "@/src/components/meta-parts";
import { NetworkLayout } from "@/src/components/network-layout";
import { CompiledArticle } from "@/src/components/news/compiled-article";
import { GoogleFavoritesPrompt } from "@/src/components/news/google-favorites-prompt";
import type { NewsStory } from "@/src/components/news/news-card";
import { OutletLink, outletName } from "@/src/components/news/outlet-link";
import { DigestBlock } from "@/src/components/newsletter/digest-block";
import { curatedOrigin, OriginMark } from "@/src/components/origin-mark";
import { TagLinks } from "@/src/components/tags/tag-links";
import { TimeAgo } from "@/src/components/time-ago";
import { ContentViewTracker } from "@/src/components/view-tracker";
import { isNotFoundError } from "@/src/lib/api-error";
import { compactCount } from "@/src/lib/home-rail-data";
import { allStoryMedia } from "@/src/lib/media";
import { newsItemPath, sourceHost, withRef } from "@/src/lib/news";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { buildMetadata, NEWS_ITEMS_INDEXABLE } from "@/src/lib/seo/metadata";
import { newsItemJsonLd, storyImageUrls } from "@/src/lib/seo/news-article";
import { serverFetch } from "@/src/lib/server-api";
import { getSessionIfKnown } from "@/src/lib/session-if-known";
import { newsShareSubject } from "@/src/lib/share/subjects";
import { NO_INDEX } from "@/src/lib/site";

type StoryPage = NewsStory & {
	extraSources?: { name: string; url: string }[];
	keyTakeaways?: string[];
	topics?: string[];
	updatedAt?: string;
	viewCount?: number;
};

const STORY_ID = /^[a-f\d]{24}$/i;

const getStory = cache(async (id: string): Promise<StoryPage | null> => {
	if (!STORY_ID.test(id)) {
		return null;
	}
	try {
		return await serverFetch<StoryPage>(`/api/news/${id}`);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
});

export async function generateMetadata({
	params,
}: {
	params: Promise<{ id: string }>;
}): Promise<Metadata> {
	const { id } = await params;
	const story = await getStory(id);
	if (!story) {
		return { robots: NO_INDEX, title: "Story not found" };
	}
	// Canonical is the story's page here; indexed while NEWS_ITEMS_INDEXABLE.
	return buildMetadata({
		description: story.summary,
		image: `/og/news/${story._id}`,
		modifiedTime: story.updatedAt,
		noindex: !NEWS_ITEMS_INDEXABLE,
		path: newsItemPath(story._id),
		publishedTime: story.postedAt,
		title: story.title,
		type: "article",
	});
}

/**
 * A news story's page on Update Night: the story as the feed shows it, a
 * little larger, with the link to read it at its source, then what people
 * here said about it.
 */
export default async function NewsStoryPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const [story, session] = await Promise.all([
		getStory(id),
		getSessionIfKnown(),
	]);
	if (!story) {
		notFound();
	}
	// A repeat merged into another story: its address moves there.
	if (story._id !== id) {
		permanentRedirect(newsItemPath(story._id));
	}
	const media = allStoryMedia(story);
	const alsoCovered = (story.extraSources ?? []).filter(
		(extra) =>
			extra.url &&
			extra.url !== story.sourceUrl &&
			!story.compiled?.sources.some((source) => source.url === extra.url)
	);
	const host = sourceHost(story.sourceUrl);
	const path = newsItemPath(story._id);
	const takeaways = story.keyTakeaways?.filter(Boolean) ?? [];
	const views = story.viewCount ?? 0;

	return (
		<NetworkLayout active="home">
			<JsonLd
				data={newsItemJsonLd({
					compiledFrom: story.compiled?.sources.map((source) => source.url),
					images: storyImageUrls(media),
					outletName: outletName(story),
					path,
					postedAt: story.postedAt,
					sourceUrl: story.sourceUrl,
					summary: story.summary,
					title: story.title,
					updatedAt: story.updatedAt,
				})}
			/>
			<ContentViewTracker id={story._id} kind="news" />
			<article className="max-w-[680px]">
				<div className="flex min-w-0 items-center gap-2">
					<BackButton fallback="/" />
					<p className="flex min-w-0 items-center gap-1.5 text-[14px] text-foreground/60 leading-5">
						<Link
							className="shrink-0 font-medium text-foreground/60 hover:text-foreground"
							href="/news"
						>
							News
						</Link>
						<span aria-hidden="true" className="text-foreground/30">
							/
						</span>
						<MetaParts separatorClassName="text-foreground/30">
							<OutletLink
								className="min-w-0 gap-1.5 font-medium text-foreground"
								icon={{ className: "rounded-[5px]", size: 18 }}
								story={story}
							/>
							<TimeAgo className="shrink-0" value={story.postedAt} />
							{curatedOrigin(story.origin) && (
								<OriginMark origin={story.origin} />
							)}
							{views > 0 && (
								<span className="shrink-0 tabular-nums">
									{compactCount(views)} {views === 1 ? "view" : "views"}
								</span>
							)}
						</MetaParts>
					</p>
				</div>
				<h1 className="mt-2 text-pretty break-words font-semibold text-[26px] text-foreground leading-[1.2] tracking-[-0.01em] sm:text-[30px]">
					{story.title}
				</h1>
				{media.length > 0 && (
					<div className="mt-4">
						<MediaGallery
							frameClassName="overflow-hidden rounded-2xl"
							media={media}
							name={story.title}
						/>
					</div>
				)}
				{story.summary && (
					<p className="mt-4 break-words text-[16.5px] text-foreground/75 leading-relaxed">
						{story.summary}
					</p>
				)}
				{story.compiled && <CompiledArticle compiled={story.compiled} />}
				{takeaways.length > 0 && (
					<ul className="mt-4 space-y-2 text-[15.5px] text-foreground/70 leading-relaxed">
						{takeaways.map((point) => (
							<li className="flex gap-3" key={point}>
								<span className="mt-[0.7em] size-1.5 shrink-0 rounded-full bg-foreground/30" />
								<span className="min-w-0 break-words">{point}</span>
							</li>
						))}
					</ul>
				)}
				<a
					className="un-more-out mt-5 inline-flex h-9 max-w-full items-center gap-1.5 rounded-full bg-frame px-4 font-medium text-[14px] text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring"
					href={withRef(story.sourceUrl)}
					rel="noopener noreferrer"
					target="_blank"
				>
					<span className="truncate">Read on {host ?? outletName(story)}</span>
					<ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
				</a>
				{alsoCovered.length > 0 && (
					<p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-foreground/60 leading-5">
						<span>Also covered by</span>
						{alsoCovered.map((extra) => (
							<a
								className="inline-flex max-w-full items-center gap-0.5 font-medium text-foreground/75 underline-offset-2 hover:text-foreground hover:underline"
								href={withRef(extra.url)}
								key={extra.url}
								rel="noopener noreferrer"
								target="_blank"
							>
								<span className="truncate">
									{extra.name || sourceHost(extra.url)}
								</span>
								<ArrowUpRight
									aria-hidden="true"
									className="size-3.5 shrink-0"
								/>
							</a>
						))}
					</p>
				)}
				<TagLinks
					className="mt-4"
					tags={normalizeNewsTopics(story.topics ?? [])}
				/>
				<ItemActions
					authenticated={session !== null}
					href={path}
					id={story._id}
					returnTo={path}
					share={newsShareSubject(story)}
					type="news"
				/>
				<GoogleFavoritesPrompt className="mt-5" />
				{isNewsletterPublic() && (
					<DigestBlock
						className="mt-5"
						source="news-story"
						title="Get stories like this by email"
					/>
				)}
			</article>
			<ItemReplies
				className="mt-8 border-border border-t pt-6"
				id={story._id}
				itemType="news"
				label={outletName(story)}
			/>
		</NetworkLayout>
	);
}
