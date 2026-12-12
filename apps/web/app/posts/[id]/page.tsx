import type { PostThreadResult } from "@updatenight/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PostThreadView } from "@/src/components/community/thread/post-thread-view";
import {
	postExcerpt,
	postPath,
} from "@/src/components/community/thread/thread-model";
import { NetworkLayout } from "@/src/components/network-layout";
import { ContentViewTracker } from "@/src/components/view-tracker";
import { isNotFoundError } from "@/src/lib/api-error";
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
	async (id: string): Promise<PostThreadResult | null> => {
		if (!OBJECT_ID.test(id)) {
			return null;
		}
		try {
			return await serverFetch<PostThreadResult>(`/api/community/posts/${id}`);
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
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const [result, viewer] = await Promise.all([
		getThread(id),
		getThreadViewer(),
	]);
	if (!result) {
		notFound();
	}
	return (
		<NetworkLayout active="home">
			<ContentViewTracker id={result.post.id} kind="post" />
			<PostThreadView key={result.post.id} result={result} viewer={viewer} />
		</NetworkLayout>
	);
}
