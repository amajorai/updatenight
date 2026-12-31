import {
	ARTICLE_MAX_LENGTH,
	ARTICLE_TITLE_MAX_LENGTH,
} from "@updatenight/types";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * The text of a published article. Its title, cover and first words are on
 * the community post with the same `_id`, which also holds the likes, the
 * replies and who may see it, so nothing here is public by itself. The two go
 * together when the post is deleted.
 */
const articleSchema = new Schema(
	{
		authorId: { type: String, required: true },
		markdown: { type: String, required: true, maxlength: ARTICLE_MAX_LENGTH },
	},
	{ collection: "articles", timestamps: true, versionKey: false }
);

articleSchema.index({ authorId: 1 });

/**
 * An article its writer is working on, saved while they type. Only the writer
 * reads it: every query names `userId`. It goes when the article is
 * published, when the writer deletes it, and with the account
 * (packages/auth/src/index.ts). `articleId` is made in the browser and is the
 * id of the published article, so saving or publishing twice never makes a
 * second one. For a published article it holds changes that are not out yet.
 */
const articleDraftSchema = new Schema(
	{
		userId: { type: String, required: true },
		articleId: { type: String, required: true },
		title: { type: String, default: "", maxlength: ARTICLE_TITLE_MAX_LENGTH },
		cover: { type: String, default: null },
		markdown: { type: String, default: "", maxlength: ARTICLE_MAX_LENGTH },
		// The "Allow reactions" switch. Left out by pages from before it.
		allowReactions: { type: Boolean },
		savedAt: { type: Date, required: true },
		// The editor (one open page) that saved it last. Null for older pages.
		editor: { type: String, default: null },
	},
	{ collection: "article_drafts", versionKey: false }
);

articleDraftSchema.index({ userId: 1, articleId: 1 }, { unique: true });
// The writer's drafts, newest first.
articleDraftSchema.index({ userId: 1, savedAt: -1 });

const Article =
	mongoose.models.Article ?? mongoose.model("Article", articleSchema);

const ArticleDraft =
	mongoose.models.ArticleDraft ??
	mongoose.model("ArticleDraft", articleDraftSchema);

export type ArticleRecord = mongoose.InferSchemaType<typeof articleSchema> & {
	_id: mongoose.Types.ObjectId;
};

export type ArticleDraftRecord = mongoose.InferSchemaType<
	typeof articleDraftSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { Article, ArticleDraft };
