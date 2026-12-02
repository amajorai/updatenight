"use client";

import type { CommunityPost, ShowcaseProject } from "@updatenight/types";
import { BriefcaseBusiness } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import type { NewsStory } from "@/src/components/news/news-card";
import { mixFeed } from "@/src/lib/feed-mix";
import { EmptyState } from "./empty-state";
import { FeedNewsCard, FeedNewsDigest } from "./feed-news-card";
import { FeedPostCard } from "./feed-post-card";
import { type ComposerViewer, PostComposer } from "./post-composer";

const sortOptions = [
	{ href: "/?sort=recent", label: "Recent", value: "recent" },
	{ href: "/?sort=trending", label: "For you", value: "trending" },
] as const;

export function FeedClient({
	initialPosts,
	initialSort,
	news,
	projects,
	viewer,
}: {
	initialPosts: CommunityPost[];
	initialSort: "recent" | "trending";
	news: NewsStory[];
	projects: ShowcaseProject[];
	/** The signed-in person, or null for a visitor. */
	viewer: ComposerViewer | null;
}) {
	const [posts, setPosts] = useState(initialPosts);

	useEffect(() => {
		setPosts(initialPosts);
	}, [initialPosts]);

	return (
		<div className="relative mx-auto max-w-[640px]">
			{/* `relative` keeps the hidden labels of the cards inside the scroll
			    area of the page; without it they add a second scrollbar. */}
			<h1 className="sr-only">Update Night</h1>
			<nav aria-label="Sort the feed" className="flex gap-1.5">
				{sortOptions.map(({ href, label, value }) => (
					<Link
						aria-current={initialSort === value ? "page" : undefined}
						className={pillClass(initialSort === value)}
						href={href}
						key={value}
					>
						{label}
					</Link>
				))}
			</nav>

			{/* On a phone the rows reach a little into the page margin, so the
			    words keep their width beside the pictures. */}
			<div className="-mx-2 mt-5 sm:mx-0">
				{/* Visitors read the feed. Only a signed-in person gets the composer. */}
				{viewer && <PostComposer projects={projects} viewer={viewer} />}

				<div className={viewer ? "mt-3 space-y-1" : "space-y-1"}>
					{mixFeed(posts, news).map((item) => {
						if (item.kind === "post") {
							return (
								<FeedPostCard
									authenticated={Boolean(viewer)}
									initialPost={item.post}
									key={item.post.id}
								/>
							);
						}
						if (item.kind === "digest") {
							return (
								<FeedNewsDigest
									key={`digest-${item.stories[0]?._id}`}
									stories={item.stories}
								/>
							);
						}
						return (
							<FeedNewsCard
								key={`news-${item.story._id}`}
								priority={item.story === news[0]}
								story={item.story}
							/>
						);
					})}
				</div>
				{posts.length === 0 && news.length === 0 && (
					<EmptyState
						actionHref="/portfolio"
						actionLabel="Create profile"
						description="Be the first to post."
						icon={BriefcaseBusiness}
						title="No posts yet"
					/>
				)}
			</div>
		</div>
	);
}
