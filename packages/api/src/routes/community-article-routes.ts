import { zValidator } from "@hono/zod-validator";
import {
	ARTICLE_DRAFT_MAX_COUNT,
	type ArticleForEditing,
	type ArticleNewerAnswer,
} from "@updatenight/types";
import { Hono } from "hono";
import {
	articleDraftInputSchema,
	articleIdSchema,
	articleInputSchema,
	articleOriginSchema,
} from "../lib/article-schemas.ts";
import {
	articleForEditing,
	deleteArticleDraft,
	listArticleDrafts,
	loadArticlePage,
	publishArticle,
	saveArticleDraft,
} from "../lib/articles.ts";
import { PostWriteError } from "../lib/community-posts.ts";
import { threadQuerySchema } from "../lib/community-schemas.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

// Long-form articles: the public page, and the drafts and changes of the
// signed-in writer. Mounted at "/" by community.ts. Likes, replies, views and
// deletion use the routes of the article's post, which has the same id.
const articles = new Hono<AppEnv>();

const NOT_FOUND = { error: "Article not found." } as const;

/** The page has an older text: the writer chooses which one to keep. */
function newerAnswer(newer: ArticleForEditing): ArticleNewerAnswer {
	return { error: "A newer version of this article is saved.", newer };
}

articles.get("/articles/drafts", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	c.header("Cache-Control", "private, no-store");
	return c.json({ drafts: await listArticleDrafts(user.id) });
});

// The article, with the first page of the replies to its post.
articles.get(
	"/articles/:articleId",
	zValidator("query", threadQuerySchema),
	async (c) => {
		const page = await loadArticlePage(
			c.req.param("articleId"),
			c.req.valid("query"),
			c.get("user")?.id
		);
		return page ? c.json(page) : c.json(NOT_FOUND, 404);
	}
);

// What the writer's editor opens with: their draft, else the published text.
articles.get(
	"/articles/:articleId/draft",
	requireUserMiddleware(),
	zValidator("param", articleIdSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const article = await articleForEditing(
			user.id,
			c.req.valid("param").articleId
		);
		c.header("Cache-Control", "private, no-store");
		return article ? c.json({ article }) : c.json(NOT_FOUND, 404);
	}
);

// Saves the draft while it is written. Safe to send twice. 409 with `newer`
// when another page saved or published a text this one never saw.
articles.put(
	"/articles/:articleId/draft",
	requireUserMiddleware(),
	zValidator("param", articleIdSchema),
	zValidator("query", articleOriginSchema),
	zValidator("json", articleDraftInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		if (await overWriteBudget("draft", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const saved = await saveArticleDraft(
			user.id,
			c.req.valid("param").articleId,
			c.req.valid("json"),
			c.req.valid("query")
		);
		if (saved === "not_found") {
			return c.json(NOT_FOUND, 404);
		}
		if (saved === "full") {
			return c.json(
				{
					error: `You have ${ARTICLE_DRAFT_MAX_COUNT} article drafts. Delete one to save another.`,
				},
				409
			);
		}
		c.header("Cache-Control", "private, no-store");
		return "newer" in saved
			? c.json(newerAnswer(saved.newer), 409)
			: c.json(saved);
	}
);

// Throws the draft away. A published article stays as it is.
articles.delete(
	"/articles/:articleId/draft",
	requireUserMiddleware(),
	zValidator("param", articleIdSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		await deleteArticleDraft(user.id, c.req.valid("param").articleId);
		return c.json({ ok: true });
	}
);

// Publishes the article, or the changes to one that is out. Safe to send
// twice. A new article spends the post budget, a change the draft budget. 409
// with `newer` as for the draft.
articles.post(
	"/articles/:articleId/publish",
	requireUserMiddleware(),
	zValidator("param", articleIdSchema),
	zValidator("query", articleOriginSchema),
	zValidator("json", articleInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		try {
			const result = await publishArticle(
				user.id,
				c.req.valid("param").articleId,
				c.req.valid("json"),
				c.req.valid("query")
			);
			if (result.outcome === "newer") {
				c.header("Cache-Control", "private, no-store");
				return c.json(newerAnswer(result.newer), 409);
			}
			if (result.outcome === "not_found") {
				return c.json(NOT_FOUND, 404);
			}
			if (result.outcome === "hidden") {
				return c.json(
					{ error: "A moderator hid this article, so it cannot be changed." },
					403
				);
			}
			return c.json(result, result.outcome === "published" ? 201 : 200);
		} catch (error) {
			if (!(error instanceof PostWriteError)) {
				throw error;
			}
			if (error.reason === "too_many_writes") {
				return c.json(TOO_MANY_WRITES, 429);
			}
			return c.json({ error: error.message }, 409);
		}
	}
);

export { articles as communityArticleRoutes };
