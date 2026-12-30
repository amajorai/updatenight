import type { PostThreadResult, ReplySort } from "@updatenight/types";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { PostInsightsPanel } from "@/src/components/community/insights/post-insights-panel";
import { PostThreadView } from "@/src/components/community/thread/post-thread-view";
import {
	postExcerpt,
	postPath,
} from "@/src/components/community/thread/thread-model";
import { NetworkLayout } from "@/src/components/network-layout";
import { ContentViewTracker } from "@/src/components/view-tracker";
import { isNotFoundError } from "@/src/lib/api-error";
import { articlePath } from "@/src/lib/articles";
import { buildMetadata, COMMUNITY_INDEXABLE } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";
import { getThreadViewer } from "@/src/lib/thread-viewer";

const OBJECT_ID = /^[a-f\d]{24}$/i;

/**
 * The post with its thread, once per request for the page and its title.
 * Null when there is no such post or it is hidden; any other failure is
 * the error page's.
 */
const getThread = cache(
	async (
		id: string,
		sort: ReplySort = "top"
	): Promise<PostThreadResult | null> => {
		if (!OBJECT_ID.test(id)) {
			return null;
		}
		try {
			return await serverFetch<PostThreadResult>(
				`/api/community/posts/${id}${sort === "newest" ? "?sort=newest" : ""}`
			);
		} catch (error) {
			if (isNotFoundError(error)) {
				return null;
			}
			throw error;
		}
	}
);

export async function generateMetadata({
	params,
}: {
	params: Promise<{ id: string }>;
}): Promise<Metadata> {
	const { id } = await params;
	const result = await getThread(id);
	if (!result) {
		return { robots: NO_INDEX, title: "Post not found" };
	}
	const { post } = result;
	if (post.gone) {
		return { robots: NO_INDEX, title: "Deleted post" };
	}
	const title = `${post.author.name} on Update Night`;
	return buildMetadata({
		absoluteTitle: true,
		description:
			postExcerpt(post.body, 160) ||
			`A ${post.type === "reply" ? "reply" : "post"} by ${post.author.name}.`,
		image: `/og/post/${post.id}`,
		imageAlt: title,
		noindex: !COMMUNITY_INDEXABLE,
		path: postPath(post.id),
		publishedTime: post.createdAt,
		title,
		type: "article",
	});
}

export default async function PostPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ sort?: string | string[] }>;
}) {
	const [{ id }, query] = await Promise.all([params, searchParams]);
	// The replies' order lives in the address, so a reload keeps it.
	const sort: ReplySort = query.sort === "newest" ? "newest" : "top";
	const [result, viewer] = await Promise.all([
		getThread(id, sort),
		getThreadViewer(),
	]);
	if (!result) {
		notFound();
	}
	// An article has a page of its own; old links and notices lead here.
	if (result.post.article && !result.post.gone) {
		redirect(
			`${articlePath(result.post.id)}${sort === "newest" ? "?sort=newest" : ""}`
		);
	}
	// A post that waits for review or was deleted has no readers to count.
	const held = Boolean(result.post.held);
	const mine = viewer?.handle && viewer.handle === result.post.author.handle;
	// The numbers of a post are its author's alone; the API checks it again.
	const insights =
		mine && !held ? <PostInsightsPanel id={result.post.id} /> : undefined;
	return (
		<NetworkLayout active="home" wideRail={insights}>
			{!(held || result.post.gone) && (
				<ContentViewTracker id={result.post.id} kind="post" />
			)}
			<PostThreadView
				insights={insights}
				key={result.post.id}
				result={result}
				viewer={viewer}
			/>
		</NetworkLayout>
	);
}
