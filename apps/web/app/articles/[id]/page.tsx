import type { ArticlePageResult } from "@updatenight/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ArticleBody } from "@/src/components/articles/article-body";
import { ArticleView } from "@/src/components/articles/article-view";
import {
	replyViewHref,
	replyViewOf,
} from "@/src/components/community/thread/thread-model";
import { JsonLd } from "@/src/components/json-ld";
import { NetworkLayout } from "@/src/components/network-layout";
import { ContentViewTracker } from "@/src/components/view-tracker";
import { isNotFoundError } from "@/src/lib/api-error";
import { articlePath, isArticleId } from "@/src/lib/articles";
import { articleJsonLd } from "@/src/lib/seo/article-jsonld";
import { buildMetadata, COMMUNITY_INDEXABLE } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";
import { getThreadViewer } from "@/src/lib/thread-viewer";

/**
 * The article with its thread, once per request for the page and its title.
 * Null when there is no such article or it is hidden; any other failure is
 * the error page's.
 */
const getArticle = cache(
	async (id: string, search: string): Promise<ArticlePageResult | null> => {
		if (!isArticleId(id)) {
			return null;
		}
		try {
			return await serverFetch<ArticlePageResult>(
				`/api/community/articles/${id}${search}`
			);
		} catch (error) {
			if (isNotFoundError(error)) {
				return null;
			}
			throw error;
		}
	}
);

interface PageProps {
	params: Promise<{ id: string }>;
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Which replies, and their order, live in the address: a reload keeps them. */
async function readPage({ params, searchParams }: PageProps) {
	const [{ id }, query] = await Promise.all([params, searchParams]);
	return getArticle(id, replyViewHref("", replyViewOf(query)));
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
	const result = await readPage(props);
	const post = result?.thread.post;
	if (!post?.article) {
		return { robots: NO_INDEX, title: "Article not found" };
	}
	const { article } = post;
	return buildMetadata({
		description: article.excerpt || `An article by ${post.author.name}.`,
		image: `/og/post/${post.id}`,
		imageAlt: `${article.title}, an article by ${post.author.name}`,
		modifiedTime: article.editedAt,
		noindex: !COMMUNITY_INDEXABLE,
		path: articlePath(post.id),
		publishedTime: post.createdAt,
		title: article.title,
		type: "article",
	});
}

export default async function ArticlePage(props: PageProps) {
	const [result, viewer] = await Promise.all([
		readPage(props),
		getThreadViewer(),
	]);
	const post = result?.thread.post;
	if (!(result && post?.article)) {
		notFound();
	}
	const { article } = post;
	return (
		<NetworkLayout active="home">
			<JsonLd
				data={articleJsonLd({
					author: post.author,
					cover: article.cover,
					createdAt: post.createdAt,
					editedAt: article.editedAt,
					excerpt: article.excerpt,
					path: articlePath(post.id),
					title: article.title,
				})}
			/>
			{!post.held && <ContentViewTracker id={post.id} kind="post" />}
			<ArticleView
				article={article}
				key={post.id}
				result={result.thread}
				viewer={viewer}
			>
				<ArticleBody markdown={result.markdown} />
			</ArticleView>
		</NetworkLayout>
	);
}
