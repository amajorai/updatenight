import {
	ARTICLE_MAX_LENGTH,
	ARTICLE_TITLE_MAX_LENGTH,
} from "@updatenight/types";
import { z } from "zod";

const MAX_URL_LENGTH = 2048;

/** An image on another site. Only https, as the site's image proxy takes. */
const coverSchema = z
	.string()
	.trim()
	.max(MAX_URL_LENGTH)
	.refine((value) => {
		try {
			const url = new URL(value);
			return (
				url.protocol === "https:" &&
				url.username.length === 0 &&
				url.password.length === 0
			);
		} catch {
			return false;
		}
	}, "Use an https link to an image.");

/** The id of an article, which the browser makes for a new one. */
export const articleIdSchema = z.object({
	articleId: z
		.string()
		.regex(/^[a-f\d]{24}$/i)
		.toLowerCase(),
});

/**
 * Which editor sends an article, and the version it started from (none for a
 * new one). `published` says that it changes an article that is out. Pages
 * from before this leave them out, and are not checked.
 */
export const articleOriginSchema = z.object({
	base: z.string().max(40).optional(),
	editor: z
		.string()
		.regex(/^[a-f\d]{24}$/i)
		.optional(),
	published: z.literal("1").optional(),
});

const titleSchema = z.string().trim().max(ARTICLE_TITLE_MAX_LENGTH);
const markdownSchema = z.string().max(ARTICLE_MAX_LENGTH);

/** An article saved while it is written: any part of it will do. */
export const articleDraftInputSchema = z
	.object({
		allowReactions: z.boolean().optional(),
		cover: coverSchema.nullable().default(null),
		markdown: markdownSchema.default(""),
		title: titleSchema.default(""),
	})
	.refine(
		(draft) =>
			draft.title.length > 0 ||
			draft.markdown.trim().length > 0 ||
			draft.cover !== null,
		{ message: "Write something first.", path: ["markdown"] }
	);

/** An article that can go out: a title and a text. */
export const articleInputSchema = z.object({
	/** Left out by pages from before the switch: it stays as it is. */
	allowReactions: z.boolean().optional(),
	cover: coverSchema.nullable().default(null),
	markdown: markdownSchema.refine((text) => text.trim().length > 0, {
		message: "Write the article first.",
	}),
	title: titleSchema.min(1, "Give the article a title."),
});

export type ArticleInput = z.infer<typeof articleInputSchema>;
export type ArticleOrigin = z.infer<typeof articleOriginSchema>;
