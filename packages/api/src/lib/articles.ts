import type {
	ArticleDraftRecord,
	ArticleRecord,
	CommunityPostRecord,
} from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import {
	ARTICLE_DRAFT_MAX_COUNT,
	type ArticleDraft,
	type ArticleDraftSummary,
	type ArticleForEditing,
} from "@updatenight/types";
import {
	type PublicPost,
	publicPost,
} from "../routes/community-public-shapes.ts";
import { ARTICLE_POSTS } from "../routes/community-visibility.ts";
import { overWriteBudget } from "../routes/community-write-budget.ts";
import type { ArticleInput } from "./article-schemas.ts";
import { articleExcerpt, readingMinutes } from "./article-text.ts";
import { createCommunityPost, PostWriteError } from "./community-posts.ts";
import { loadPostThread, type PostThread } from "./community-threads.ts";
import type { PageQuery } from "./paged-find.ts";

/**
 * Long-form articles. A published article is a community post that carries
 * the article's card, so likes, replies, reports, moderation and deletion are
 * those of any post; its text is kept apart, under the id of the post. What a
 * member is still writing is a draft that only they can read, for a new
 * article and for changes to one that is out.
 */

/** The member's own post of an article, or null when there is none. */
async function ownArticlePost(userId: string, articleId: string) {
	const { CommunityPost } = await import("@updatenight/db");
	return CommunityPost.findOne({ _id: articleId, authorId: userId })
		.select("_id article deletedAt status")
		.lean<Pick<
			CommunityPostRecord,
			"_id" | "article" | "deletedAt" | "status"
		> | null>();
}

/** Whether the id is taken by a post that is not an article of the member. */
async function takenByAnother(userId: string, articleId: string) {
	const { Article, CommunityPost } = await import("@updatenight/db");
	const [post, text] = await Promise.all([
		CommunityPost.findById(articleId)
			.select("_id article authorId")
			.lean<Pick<CommunityPostRecord, "article" | "authorId"> | null>(),
		Article.findById(articleId)
			.select("_id authorId")
			.lean<Pick<ArticleRecord, "authorId"> | null>(),
	]);
	return (
		(post !== null && !(post.article && post.authorId === userId)) ||
		(text !== null && text.authorId !== userId)
	);
}

function draftOf(draft: ArticleDraftRecord, published: boolean): ArticleDraft {
	return {
		cover: draft.cover ?? null,
		id: draft.articleId,
		markdown: draft.markdown,
		published,
		savedAt: draft.savedAt.toISOString(),
		title: draft.title,
	};
}

/** The member's article drafts, newest first, without their text. */
export async function listArticleDrafts(
	userId: string
): Promise<ArticleDraftSummary[]> {
	const { ArticleDraft: Draft, CommunityPost } = await import(
		"@updatenight/db"
	);
	const drafts = await Draft.find({ userId })
		.sort({ savedAt: -1, _id: -1 })
		.limit(ARTICLE_DRAFT_MAX_COUNT)
		.select("articleId savedAt title")
		.lean<Pick<ArticleDraftRecord, "articleId" | "savedAt" | "title">[]>();
	if (drafts.length === 0) {
		return [];
	}
	const posts = await CommunityPost.find({
		_id: { $in: drafts.map((draft) => draft.articleId) },
		authorId: userId,
	})
		.select("_id")
		.lean<Pick<CommunityPostRecord, "_id">[]>();
	const published = new Set(posts.map((post) => post._id.toString()));
	return drafts.map((draft) => ({
		id: draft.articleId,
		published: published.has(draft.articleId),
		savedAt: draft.savedAt.toISOString(),
		title: draft.title,
	}));
}

/**
 * What the editor opens with: the draft when there is one, else the
 * published text. Null when the member has neither.
 */
export async function articleForEditing(
	userId: string,
	articleId: string
): Promise<ArticleForEditing | null> {
	const { Article, ArticleDraft: Draft } = await import("@updatenight/db");
	const [draft, post] = await Promise.all([
		Draft.findOne({ articleId, userId }).lean<ArticleDraftRecord | null>(),
		ownArticlePost(userId, articleId),
	]);
	if (post && !post.article) {
		return null;
	}
	if (draft) {
		return draftOf(draft, post !== null);
	}
	const text = post
		? await Article.findOne({
				_id: articleId,
				authorId: userId,
			}).lean<ArticleRecord | null>()
		: null;
	if (!(post?.article && text)) {
		return null;
	}
	return {
		cover: post.article.cover ?? null,
		id: articleId,
		markdown: text.markdown,
		published: true,
		savedAt: null,
		title: post.article.title,
	};
}

/**
 * Saves the draft of an article: the first save adds it, a later one changes
 * it. "full" when the member has no room for another draft, "not_found" when
 * the id is not theirs to write to.
 */
export async function saveArticleDraft(
	userId: string,
	articleId: string,
	input: ArticleInput
): Promise<{ savedAt: string } | "full" | "not_found"> {
	const { ArticleDraft: Draft } = await import("@updatenight/db");
	const own = { articleId, userId };
	if (!(await Draft.exists(own))) {
		if (await takenByAnother(userId, articleId)) {
			return "not_found";
		}
		if ((await Draft.countDocuments({ userId })) >= ARTICLE_DRAFT_MAX_COUNT) {
			return "full";
		}
	}
	const savedAt = new Date();
	const write = () =>
		Draft.updateOne(own, { $set: { ...input, savedAt } }, { upsert: true });
	try {
		await write();
	} catch (error) {
		// Two first saves at once: the other one added the draft, so this one
		// changes it.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		await write();
	}
	return { savedAt: savedAt.toISOString() };
}

/** Deletes the member's draft. A draft that is already gone is fine. */
export async function deleteArticleDraft(
	userId: string,
	articleId: string
): Promise<void> {
	const { ArticleDraft: Draft } = await import("@updatenight/db");
	await Draft.deleteOne({ articleId, userId });
}

/** The text a post keeps for what reads posts as plain text. */
function postBody(title: string, excerpt: string): string {
	return excerpt ? `${title}\n\n${excerpt}` : title;
}

function cardOf({ cover, markdown, title }: ArticleInput) {
	return {
		cover,
		excerpt: articleExcerpt(markdown),
		readingMinutes: readingMinutes(markdown),
		title,
	};
}

export type ArticleWriteResult =
	| { id: string; outcome: "published" | "unchanged" | "updated" }
	| { outcome: "hidden" | "not_found" };

/** Writes the text of the member's article under its id. */
async function storeText(userId: string, articleId: string, markdown: string) {
	const { Article } = await import("@updatenight/db");
	await Article.updateOne(
		{ _id: articleId, authorId: userId },
		{ $set: { markdown } },
		{ upsert: true }
	);
}

/** Changes an article that is out, and marks it as edited. */
async function updatePublished(
	userId: string,
	articleId: string,
	input: ArticleInput,
	post: NonNullable<Awaited<ReturnType<typeof ownArticlePost>>>
): Promise<ArticleWriteResult> {
	if (!post.article || post.deletedAt) {
		return { outcome: "not_found" };
	}
	// A moderator took it down: it cannot be changed into something else.
	if (post.status !== "published") {
		return { outcome: "hidden" };
	}
	const { Article, CommunityPost } = await import("@updatenight/db");
	const text = await Article.findOne({
		_id: articleId,
		authorId: userId,
	}).lean<ArticleRecord | null>();
	const same =
		text?.markdown === input.markdown &&
		post.article.title === input.title &&
		(post.article.cover ?? null) === input.cover;
	if (!same) {
		if (await overWriteBudget("draft", userId)) {
			throw new PostWriteError("too_many_writes", "Too many requests");
		}
		const card = cardOf(input);
		// The card first: when the text fails, trying again still finds a
		// difference and writes both.
		await CommunityPost.updateOne(
			{ _id: articleId, authorId: userId, deletedAt: null },
			{
				$set: {
					article: { ...card, editedAt: new Date() },
					body: postBody(card.title, card.excerpt),
				},
			}
		);
		await storeText(userId, articleId, input.markdown);
	}
	await deleteArticleDraft(userId, articleId);
	return { id: articleId, outcome: same ? "unchanged" : "updated" };
}

/**
 * Publishes the article, or puts out the changes to one that is out. Safe to
 * send twice: the id is made once, so the second time finds the post. The
 * draft goes last. Throws PostWriteError for the rules of a post: a public
 * profile and the hourly limit.
 */
export async function publishArticle(
	userId: string,
	articleId: string,
	input: ArticleInput
): Promise<ArticleWriteResult> {
	const existing = await ownArticlePost(userId, articleId);
	if (existing) {
		return await updatePublished(userId, articleId, input, existing);
	}
	if (await takenByAnother(userId, articleId)) {
		return { outcome: "not_found" };
	}
	const card = cardOf(input);
	try {
		await createCommunityPost(
			userId,
			{
				body: postBody(card.title, card.excerpt),
				tags: [],
				type: "discussion",
			},
			{
				card,
				id: articleId,
				store: () => storeText(userId, articleId, input.markdown),
			}
		);
	} catch (error) {
		// Sent twice at once: the other one made the post.
		const post = isDuplicateKeyError(error)
			? await ownArticlePost(userId, articleId)
			: null;
		if (!post) {
			throw error;
		}
		return await updatePublished(userId, articleId, input, post);
	}
	await deleteArticleDraft(userId, articleId);
	return { id: articleId, outcome: "published" };
}

/** The articles among the posts matching `filter`: the newest, and how many. */
export async function articlesAmong(
	filter: Record<string, unknown>,
	limit: number,
	viewerId?: string
): Promise<{ items: PublicPost[]; total: number }> {
	const { CommunityPost } = await import("@updatenight/db");
	const where = { ...filter, ...ARTICLE_POSTS };
	const [posts, total] = await Promise.all([
		CommunityPost.find(where)
			.sort({ createdAt: -1 })
			.limit(limit)
			.lean<CommunityPostRecord[]>(),
		CommunityPost.countDocuments(where),
	]);
	return { items: posts.map((post) => publicPost(post, viewerId)), total };
}

/**
 * The page of one article: its text and the thread of its post, for whoever
 * may open that post. Null for anything else.
 */
export async function loadArticlePage(
	articleId: string,
	query: PageQuery,
	viewerId?: string
): Promise<{ markdown: string; thread: PostThread } | null> {
	const thread = await loadPostThread(articleId, query, viewerId);
	if (!thread?.post.article) {
		return null;
	}
	const { Article } = await import("@updatenight/db");
	const text = await Article.findById(articleId)
		.select("markdown")
		.lean<Pick<ArticleRecord, "markdown"> | null>();
	return text ? { markdown: text.markdown, thread } : null;
}
