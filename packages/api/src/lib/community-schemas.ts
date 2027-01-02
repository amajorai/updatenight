import {
	BUILD_COVER_STYLES,
	BUILD_EVENT_TYPES,
	BUILD_PROJECT_TYPES,
	BUILDER_ACCOUNT_TYPES,
	COMMUNITY_POST_TYPES,
	POST_DRAFT_MAX_LENGTH,
	POST_DRAFT_MAX_PHOTOS,
	REPLY_FILTERS,
	REPLY_SORTS,
	REPLY_TARGET_TYPES,
} from "@updatenight/types";
import {
	COMMUNITY_LINK_LENGTH,
	COMMUNITY_MAX_SKILLS,
	COMMUNITY_MAX_TAGS,
	COMMUNITY_TAG_LENGTH,
} from "@updatenight/types/community-limits";
import { mapPlaceOf } from "@updatenight/types/map-places";
import { MAX_LINKED_ACCOUNTS } from "@updatenight/types/social-links";
import { z } from "zod";

const webUrlSchema = z
	.string()
	.trim()
	.max(COMMUNITY_LINK_LENGTH)
	.url()
	.refine((value) => {
		try {
			const url = new URL(value);
			return (
				(url.protocol === "https:" || url.protocol === "http:") &&
				url.username.length === 0 &&
				url.password.length === 0
			);
		} catch {
			return false;
		}
	}, "Use a public http or https URL without embedded credentials.");

const handleSchema = z
	.string()
	.trim()
	.toLowerCase()
	.min(3)
	.max(24)
	.regex(/^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])$/);

const listedWordSchema = z.string().trim().min(1).max(COMMUNITY_TAG_LENGTH);
const tagListSchema = z.array(listedWordSchema).max(COMMUNITY_MAX_TAGS);
const eachTagOnce = (tags: string[]) => [
	...new Set(tags.map((tag) => tag.toLowerCase())),
];
const tagsSchema = tagListSchema.default([]).transform(eachTagOnce);

const profileFieldsSchema = z.object({
	accountType: z.enum(BUILDER_ACCOUNT_TYPES),
	bio: z.string().trim().max(600).default(""),
	displayName: z.string().trim().min(1).max(80),
	handle: handleSchema,
	headline: z.string().trim().max(120).default(""),
	isPublic: z.boolean().default(true),
	location: z.string().trim().max(80).default(""),
	mapPlace: z.string().max(80).default(""),
	onMap: z.boolean().default(false),
	openToWork: z.boolean().default(false),
	skills: z
		.array(listedWordSchema)
		.max(COMMUNITY_MAX_SKILLS)
		.default([])
		.transform((skills) => [
			...new Set(skills.map((skill) => skill.toLowerCase())),
		]),
	/** Left out it stays as it is; an empty text removes it. */
	websiteUrl: z.union([webUrlSchema, z.literal("")]).optional(),
});

/**
 * A profile is on the world map only while it is public, with the switch on
 * and a place from the list. Anything else saves it as off, with no place.
 */
export const publicProfileInputSchema = profileFieldsSchema
	.refine(
		({ isPublic, mapPlace, onMap }) =>
			!(isPublic && onMap) || mapPlaceOf(mapPlace) !== undefined,
		{ message: "Pick a country or city for the map.", path: ["mapPlace"] }
	)
	.transform((profile) => {
		const onMap = profile.isPublic && profile.onMap;
		return { ...profile, mapPlace: onMap ? profile.mapPlace : "", onMap };
	});

export const projectInputSchema = z.object({
	category: z.string().trim().min(1).max(48),
	description: z.string().trim().min(1).max(2400),
	demoUrl: webUrlSchema.optional(),
	tags: tagsSchema,
	tagline: z.string().trim().min(1).max(180),
	title: z.string().trim().min(1).max(100),
	type: z.enum(BUILD_PROJECT_TYPES),
	coverStyle: z.enum(BUILD_COVER_STYLES).default("violet"),
	sourceUrl: webUrlSchema.optional(),
});

/** The one part of a project that changes on its page: its name. */
export const projectTitleSchema = projectInputSchema
	.pick({ title: true })
	.strict();

export const postInputSchema = z.object({
	body: z.string().trim().min(1).max(2000),
	projectId: z
		.string()
		.regex(/^[a-f\d]{24}$/i)
		.optional(),
	tags: tagsSchema,
	type: z.enum(COMMUNITY_POST_TYPES),
});

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

/** The photos of a post in the order they show, each by its upload. */
const attachmentsSchema = z
	.array(
		z.object({
			alt: z.string().trim().max(200).default(""),
			id: objectIdSchema.toLowerCase(),
		})
	)
	.max(POST_DRAFT_MAX_PHOTOS)
	.refine(
		(photos) => new Set(photos.map(({ id }) => id)).size === photos.length,
		{ message: "A post holds each photo once." }
	);

/** A change of a post by its author. What is left out stays as it is. */
export const postEditInputSchema = z.object({
	attachments: attachmentsSchema.optional(),
	body: postInputSchema.shape.body,
	// No default here: an edit that names no tags leaves them alone.
	tags: tagListSchema.transform(eachTagOnce).optional(),
});

/**
 * A new post on the feed, or a reply: a post that answers another post
 * (`replyToId`) or a news story or catalog entry (`target`). A reply takes
 * the type "reply", whatever type the request names.
 */
export const newPostInputSchema = postInputSchema
	.extend({
		/** The linked accounts a new post goes to as well, by id. */
		crossPostTo: z.array(objectIdSchema).max(MAX_LINKED_ACCOUNTS).optional(),
		/** Whether people can react; left out they can not. A reply has no say. */
		allowReactions: z.boolean().optional(),
		attachments: attachmentsSchema.optional(),
		/** The saved draft this post was written from; it goes once this posts. */
		draftKey: z.uuid().optional(),
		replyToId: objectIdSchema.optional(),
		target: z
			.object({
				itemId: objectIdSchema,
				itemType: z.enum(REPLY_TARGET_TYPES),
			})
			.optional(),
		type: z.enum(COMMUNITY_POST_TYPES).default("discussion"),
	})
	.refine((input) => !(input.replyToId && input.target), {
		message: "A reply answers a post or an item, not both.",
		path: ["target"],
	});

/** The key of a saved draft, which the browser makes. */
export const postDraftKeySchema = z.object({ key: z.uuid() });

/** A post saved to finish later: any text or photo will do. */
export const postDraftInputSchema = z
	.object({
		allowReactions: z.boolean().optional(),
		markdown: z.string().max(POST_DRAFT_MAX_LENGTH),
		photos: z
			.array(
				z.object({
					alt: z.string().trim().max(200).default(""),
					id: z.string().regex(/^[\w-]{1,100}$/),
					name: z.string().max(255).default(""),
					url: webUrlSchema,
				})
			)
			.max(POST_DRAFT_MAX_PHOTOS)
			.default([]),
		projectId: objectIdSchema.nullable().default(null),
		type: z.enum(COMMUNITY_POST_TYPES),
	})
	.refine(
		(draft) => draft.markdown.trim().length > 0 || draft.photos.length > 0,
		{ message: "Write something first.", path: ["markdown"] }
	);

/** One page of a thread's direct replies. */
export const threadQuerySchema = z.object({
	limit: z.coerce.number().int().min(1).max(30).default(20),
	page: z.coerce.number().int().min(1).max(500).default(1),
	/** Which replies; an unknown filter shows all, as the page does. */
	show: z.enum(REPLY_FILTERS).catch("all"),
	/** An unknown sort falls back to Top, as the page's switch does. */
	sort: z.enum(REPLY_SORTS).catch("top"),
});

/** More of the answers under one reply, oldest first, after the first ones. */
export const answersQuerySchema = z.object({
	limit: z.coerce.number().int().min(1).max(30).default(10),
	offset: z.coerce.number().int().min(0).max(5000).default(0),
});

const eventFieldsSchema = z.object({
	description: z.string().trim().min(1).max(4000),
	endsAt: z.string().datetime(),
	location: z.string().trim().max(120).default(""),
	mode: z.enum(["online", "in-person"]),
	prize: z.string().trim().max(120).default(""),
	registrationUrl: webUrlSchema.optional(),
	startsAt: z.string().datetime(),
	tags: tagsSchema,
	title: z.string().trim().min(1).max(120),
	type: z.enum(BUILD_EVENT_TYPES),
});

export const eventInputSchema = eventFieldsSchema
	.refine((event) => new Date(event.endsAt) > new Date(event.startsAt), {
		message: "End time must be after start time.",
		path: ["endsAt"],
	})
	.refine((event) => event.mode !== "in-person" || event.location.length > 0, {
		message: "Add a location for in-person events.",
		path: ["location"],
	});

const adminEventPatchFieldsSchema = eventFieldsSchema
	.partial()
	.extend({
		// No defaults here: a patch that names none of these leaves them alone.
		location: eventFieldsSchema.shape.location.removeDefault().optional(),
		prize: eventFieldsSchema.shape.prize.removeDefault().optional(),
		tags: tagListSchema.transform(eachTagOnce).optional(),
		registrationUrl: z.union([webUrlSchema, z.literal("")]).optional(),
		status: z.enum(["published", "cancelled"]).optional(),
	})
	.strict();

export const adminEventPatchSchema = z.preprocess((patch) => {
	if (
		typeof patch !== "object" ||
		patch === null ||
		Array.isArray(patch) ||
		Object.keys(patch).length > 0
	) {
		return patch;
	}
	return;
}, adminEventPatchFieldsSchema);

/** Page fields of a community list: at most 30 rows a page, 500 pages. */
function pageFields(defaultLimit: number) {
	return {
		limit: z.coerce.number().int().min(1).max(30).default(defaultLimit),
		page: z.coerce.number().int().min(1).max(500).default(1),
	};
}

/** A point in time as an ISO date; the feed counts posts written after it. */
const sinceField = z.iso.datetime({ offset: true }).pipe(z.coerce.date());

export const feedQuerySchema = z.object({
	...pageFields(20),
	/** Only the posts written after this time: the ones the new posts pill counts. */
	since: sinceField.optional(),
	sort: z.enum(["recent", "trending"]).default("recent"),
	/** Only the posts of this time or older: the feed from a kept place on. */
	until: sinceField.optional(),
});

export const newPostsQuerySchema = z.object({ since: sinceField });

export const projectQuerySchema = z.object({
	category: z.string().trim().max(48).optional(),
	...pageFields(24),
	q: z.string().trim().max(100).optional(),
	type: z.enum(BUILD_PROJECT_TYPES).optional(),
});

export const talentQuerySchema = z.object({
	...pageFields(24),
	openToWork: z
		.enum(["true", "false"])
		.transform((value) => value === "true")
		.optional(),
	q: z.string().trim().max(100).optional(),
	skill: z.string().trim().max(32).optional(),
});

export const eventQuerySchema = z.object({
	...pageFields(24),
	q: z.string().trim().max(100).optional(),
	type: z.enum(BUILD_EVENT_TYPES).optional(),
	window: z.enum(["all", "upcoming", "past"]).default("upcoming"),
});

export type PublicProfileInput = z.infer<typeof publicProfileInputSchema>;
export type ProjectInput = z.infer<typeof projectInputSchema>;
export type PostInput = z.infer<typeof postInputSchema>;
export type NewPostInput = z.infer<typeof newPostInputSchema>;
export type PostEditInput = z.infer<typeof postEditInputSchema>;
export type AttachmentInput = z.infer<typeof attachmentsSchema>[number];
export type PostDraftInput = z.infer<typeof postDraftInputSchema>;
export type EventInput = z.infer<typeof eventInputSchema>;
export type AdminEventPatch = z.infer<typeof adminEventPatchSchema>;
