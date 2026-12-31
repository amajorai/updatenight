import type {
	ArticleDraftRecord,
	ArticleRecord,
	CommunityPostRecord,
} from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import {
	ARTICLE_DRAFT_MAX_COUNT,
	type ArticleDraftSummary,
	type ArticleForEditing,
} from "@updatenight/types";
import {
	type PublicPost,
	publicPost,
} from "../routes/community-public-shapes.ts";
import { ARTICLE_POSTS } from "../routes/community-visibility.ts";
import { overWriteBudget } from "../routes/community-write-budget.ts";
import type { ArticleInput, ArticleOrigin } from "./article-schemas.ts";
import { articleExcerpt, readingMinutes } from "./article-text.ts";
import { createCommunityPost, PostWriteError } from "./community-posts.ts";
import { loadPostThread, type PostThread } from "./community-threads.ts";
import type { PageQuery } from "./paged-find.ts";
import { setAllowReactions } from "./post-reactions.ts";
import { allowsReactions } from "./reaction-summary.ts";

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
		.select("_id allowReactions article createdAt deletedAt status type")
		.lean<Pick<
			CommunityPostRecord,
			| "_id"
			| "allowReactions"
			| "article"
			| "createdAt"
			| "deletedAt"
			| "status"
			| "type"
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

function draftOf(
	draft: ArticleDraftRecord,
	post: Awaited<ReturnType<typeof ownArticlePost>>
): ArticleForEditing {
	return {
		allowReactions: draft.allowReactions ?? post?.allowReactions ?? true,
		cover: draft.cover ?? null,
		id: draft.articleId,
		markdown: draft.markdown,
		published: post !== null,
		savedAt: draft.savedAt.toISOString(),
		title: draft.title,
		version: draft.savedAt.toISOString(),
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

/** The text the account has now, and the draft it comes from. */
interface CurrentText {
	article: ArticleForEditing;
	draft: ArticleDraftRecord | null;
}

/**
 * The draft when there is one, else the published text. Null when the member
 * has neither.
 */
async function currentText(
	userId: string,
	articleId: string
): Promise<CurrentText | null> {
	const { Article, ArticleDraft: Draft } = await import("@updatenight/db");
	const [draft, post] = await Promise.all([
		Draft.findOne({ articleId, userId }).lean<ArticleDraftRecord | null>(),
		ownArticlePost(userId, articleId),
	]);
	if (post && !post.article) {
		return null;
	}
	if (draft) {
		return { article: draftOf(draft, post), draft };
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
		article: {
			allowReactions: allowsReactions(post),
			cover: post.article.cover ?? null,
			id: articleId,
			markdown: text.markdown,
			published: true,
			savedAt: null,
			title: post.article.title,
			version: (post.article.editedAt ?? post.createdAt).toISOString(),
		},
		draft: null,
	};
}

/** What the editor opens with. Null when the member has no such article. */
export async function articleForEditing(
	userId: string,
	articleId: string
): Promise<ArticleForEditing | null> {
	return (await currentText(userId, articleId))?.article ?? null;
}

function sameText(one: ArticleInput, other: ArticleInput): boolean {
	return (
		one.markdown === other.markdown &&
		one.title === other.title &&
		one.cover === other.cover
	);
}

/**
 * Whether the account has a text the editor never saw: another page saved or
 * published after this one was opened. The editor's own last save is never
 * newer, also when its answer got lost, and the same words are no loss.
 */
function neverSeen(
	{ article, draft }: CurrentText,
	input: ArticleInput,
	{ base, editor }: ArticleOrigin
): boolean {
	return !(
		draft?.editor === editor ||
		article.version === base ||
		sameText(article, input)
	);
}

/** Why the member cannot start a draft under this id, or null when they can. */
async function noNewDraft(
	userId: string,
	articleId: string
): Promise<"full" | "not_found" | null> {
	const { ArticleDraft: Draft } = await import("@updatenight/db");
	if (await Draft.exists({ articleId, userId })) {
		return null;
	}
	if (await takenByAnother(userId, articleId)) {
		return "not_found";
	}
	return (await Draft.countDocuments({ userId })) >= ARTICLE_DRAFT_MAX_COUNT
		? "full"
		: null;
}

/**
 * Saves the draft of an article: the first save adds it, a later one changes
 * it. "full" when the member has no room for another draft, "not_found" when
 * the id is not theirs to write to. An editor that says what it started from
 * gets a newer text back instead of writing over it.
 */
export async function saveArticleDraft(
	userId: string,
	articleId: string,
	input: ArticleInput,
	origin: ArticleOrigin = {}
): Promise<
	{ newer: ArticleForEditing } | { savedAt: string } | "full" | "not_found"
> {
	const { editor = null } = origin;
	const current = editor ? await currentText(userId, articleId) : null;
	if (current && neverSeen(current, input, origin)) {
		return { newer: current.article };
	}
	const { ArticleDraft: Draft } = await import("@updatenight/db");
	const own = { articleId, userId };
	const savedAt = new Date();
	const saved = { savedAt: savedAt.toISOString() };
	const update = { $set: { ...input, editor, savedAt } };
	if (current?.draft) {
		const { matchedCount } = await Draft.updateOne(
			{ ...own, savedAt: current.draft.savedAt },
			update
		);
		// Another page wrote or deleted it just now, so look again.
		return matchedCount > 0
			? saved
			: await saveArticleDraft(userId, articleId, input, origin);
	}
	const refused = await noNewDraft(userId, articleId);
	if (refused) {
		return refused;
	}
	try {
		await Draft.updateOne(own, update, { upsert: true });
	} catch (error) {
		// Two first saves at once: the other one added the draft, so this one
		// changes it.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		return await saveArticleDraft(userId, articleId, input, origin);
	}
	return saved;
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
	| { newer: ArticleForEditing; outcome: "newer" }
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

/**
 * Writes the changes to the card and the text of an article that is out.
 * Answers why not when it was deleted or hidden meanwhile, else null.
 */
async function writeChanges(
	userId: string,
	articleId: string,
	input: ArticleInput
): Promise<"hidden" | "not_found" | null> {
	const { Article, CommunityPost } = await import("@updatenight/db");
	const card = cardOf(input);
	const own = { _id: articleId, authorId: userId };
	// The card first: when the text fails, trying again still finds a
	// difference and writes both.
	const { matchedCount } = await CommunityPost.updateOne(
		{ ...own, deletedAt: null, status: "published" },
		{
			$set: {
				article: { ...card, editedAt: new Date() },
				body: postBody(card.title, card.excerpt),
			},
		}
	);
	if (matchedCount > 0) {
		await storeText(userId, articleId, input.markdown);
	}
	const post = await ownArticlePost(userId, articleId);
	if (!post || post.deletedAt) {
		// A deleted article leaves no text behind.
		await Article.deleteOne(own);
		return "not_found";
	}
	return matchedCount > 0 ? null : "hidden";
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
	const { Article } = await import("@updatenight/db");
	const text = await Article.findOne({
		_id: articleId,
		authorId: userId,
	}).lean<ArticleRecord | null>();
	const same =
		text?.markdown === input.markdown &&
		post.article.title === input.title &&
		(post.article.cover ?? null) === input.cover;
	const { allowReactions = allowsReactions(post) } = input;
	const switched = allowReactions !== allowsReactions(post);
	if ((switched || !same) && (await overWriteBudget("draft", userId))) {
		throw new PostWriteError("too_many_writes", "Too many requests");
	}
	if (!same) {
		const refused = await writeChanges(userId, articleId, input);
		if (refused) {
			return { outcome: refused };
		}
	}
	// The switch is no change of the text, so it leaves no "edited" mark.
	if (switched) {
		await setAllowReactions(userId, articleId, allowReactions);
	}
	await deleteArticleDraft(userId, articleId);
	const outcome = same && !switched ? "unchanged" : "updated";
	return { id: articleId, outcome };
}

/**
 * Publishes the article, or puts out the changes to one that is out. Safe to
 * send twice: the id is made once, so the second time finds the post. The
 * draft goes last. An editor that says what it started from gets a newer text
 * back, as in `saveArticleDraft`. Throws PostWriteError for the rules of a
 * post: a public profile and the hourly limit.
 */
export async function publishArticle(
	userId: string,
	articleId: string,
	input: ArticleInput,
	origin: ArticleOrigin = {}
): Promise<ArticleWriteResult> {
	const current = origin.editor ? await currentText(userId, articleId) : null;
	if (current && neverSeen(current, input, origin)) {
		return { newer: current.article, outcome: "newer" };
	}
	const existing = await ownArticlePost(userId, articleId);
	if (existing) {
		return await updatePublished(userId, articleId, input, existing);
	}
	// Deleted since the editor opened it: changes never put it out again.
	if (origin.published) {
		return { outcome: "not_found" };
	}
	if (await takenByAnother(userId, articleId)) {
		return { outcome: "not_found" };
	}
	const card = cardOf(input);
	try {
		await createCommunityPost(
			userId,
			{
				allowReactions: input.allowReactions,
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
			.sort({ createdAt: -1, _id: -1 })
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
