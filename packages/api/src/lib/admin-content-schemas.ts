import { normalizeNewsTopics, normalizeTags } from "@updatenight/types/tags";
import { z } from "zod";

/**
 * The bodies of the admin forms for news stories and brands. The admin
 * routes hand only these fields to the database: a field the forms do not
 * have (an id, a query operator, an AI or image field) never reaches a
 * document, whoever sends it. Values are held to a type and a length, not
 * to a format, so a story or brand that is stored already can still be
 * saved from its form.
 */

const MAX_URL_LENGTH = 2048;
const MAX_TOPICS = 50;
const MAX_TOPIC_LENGTH = 100;

/** A text field that has to say something, without the blanks around it. */
const line = (max: number) => z.string().trim().min(1).max(max);

/** The tags of a catalog entry, each in its main form. */
export const tagsSchema = z
	.array(z.string())
	.transform((tags) => normalizeTags(tags, Number.POSITIVE_INFINITY));

/** What a catalog entry costs. */
export const pricingSchema = z.enum([
	"free",
	"freemium",
	"paid",
	"open-source",
	"unknown",
]);

/**
 * The topics as a list, each in its main form. The web form sends its one
 * line with commas, a script may send the list itself.
 */
const topicsSchema = z
	.union([
		z.string().max(MAX_TOPICS * MAX_TOPIC_LENGTH),
		z.array(z.string()).max(MAX_TOPICS),
	])
	.transform((value) =>
		(typeof value === "string" ? value.split(",") : value)
			.map((topic) => topic.trim())
			.filter(Boolean)
	)
	.pipe(z.array(z.string().max(MAX_TOPIC_LENGTH)).max(MAX_TOPICS))
	.transform(normalizeNewsTopics);

/** A day ("2026-12-06") or a date with its time, as the forms send it. */
const dateSchema = z.string().trim().min(1).max(40).pipe(z.coerce.date());

/** The id of a stored document, as text. */
const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i);

const newsFields = {
	title: line(500),
	summary: line(20_000),
	sourceUrl: line(MAX_URL_LENGTH),
	sourceName: line(200),
	postedAt: dateSchema,
	topics: topicsSchema,
	status: z.enum(["draft", "published"]),
	// The publisher profile of the outlet, for a request that names it
	// itself. The forms leave it out and the news linker finds it from the
	// source address.
	brandId: objectIdSchema,
};

/**
 * POST /admin/news: a new story. The model gives the topics and the status
 * their defaults.
 */
export const adminNewsCreateSchema = z.object({
	...newsFields,
	topics: topicsSchema.optional(),
	status: newsFields.status.optional(),
	brandId: objectIdSchema.optional(),
});

/** PATCH /admin/news/:id: any of the fields above. */
export const adminNewsPatchSchema = z.object(newsFields).partial();

/**
 * PATCH /admin/brands/:id: any of the brand's form fields. An empty website
 * or description is the form's way to clear it. The slug is one path
 * segment of /publishers/:slug.
 */
export const adminBrandPatchSchema = z
	.object({
		name: line(200),
		slug: line(200).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
		website: z.string().trim().max(MAX_URL_LENGTH),
		description: z.string().trim().max(5000),
		verified: z.boolean(),
	})
	.partial();
