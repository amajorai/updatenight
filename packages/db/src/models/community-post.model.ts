import { ARTICLE_TITLE_MAX_LENGTH } from "@updatenight/types";
import mongoose from "mongoose";

const { Schema } = mongoose;

/** Every value a post's `type` can hold; replies are posts of type "reply". */
export const COMMUNITY_POST_RECORD_TYPES = [
	"launch",
	"build-update",
	"discussion",
	"reply",
] as const;

/** The automatic feed rows (news, catalog entries) a thread can hang from. */
const replyTargetSchema = new Schema(
	{
		itemType: { type: String, enum: ["news", "entry"], required: true },
		itemId: { type: String, required: true },
	},
	{ _id: false, versionKey: false }
);

/** Where a post came from, for the replies the replies migration moved in. */
const migratedFromSchema = new Schema(
	{
		kind: { type: String, enum: ["post", "item"], required: true },
		containerId: { type: String, required: true },
	},
	{ _id: false, versionKey: false }
);

/** A photo of the post. Where its file is stored is on PostUpload only. */
export const postAttachmentSchema = new Schema(
	{
		id: { type: String, required: true },
		url: { type: String, required: true },
		width: { type: Number, required: true },
		height: { type: Number, required: true },
		alt: { type: String, default: "" },
	},
	{ _id: false, versionKey: false }
);

/**
 * The card of a long-form article, on the post that stands for it in the
 * feed. The article's text is in `articles`, under the id of this post.
 */
const articleCardSchema = new Schema(
	{
		title: {
			type: String,
			required: true,
			trim: true,
			maxlength: ARTICLE_TITLE_MAX_LENGTH,
		},
		cover: { type: String, default: null },
		excerpt: { type: String, default: "" },
		readingMinutes: { type: Number, required: true },
		editedAt: { type: Date, default: null },
	},
	{ _id: false, versionKey: false }
);

/** One person's emoji on a post. Who it was stays with the server. */
const reactionSchema = new Schema(
	{
		emoji: { type: String, required: true },
		by: { type: String, required: true },
		at: { type: Date, required: true },
	},
	{ _id: false, versionKey: false }
);

/** When the author was last told that this person reacted. */
const reactionAlertSchema = new Schema(
	{
		by: { type: String, required: true },
		at: { type: Date, required: true },
	},
	{ _id: false, versionKey: false }
);

/**
 * The version the post shows now, once it was changed. The versions before it
 * are in `post_revisions` (PostRevision).
 */
const editSchema = new Schema(
	{
		// Counts up from 0, the version first posted.
		version: { type: Number, required: true },
		at: { type: Date, required: true },
		by: { type: String, required: true },
		byStaff: { type: Boolean, required: true },
		// The version everybody sees as the original: the last quick fix, or 0.
		original: { type: Number, required: true },
		// The last version a moderator wrote. Only moderators read older ones.
		moderated: { type: Number, default: null },
	},
	{ _id: false, versionKey: false }
);

/**
 * A post on the community feed. A reply is a post too: it names the post it
 * answers (`replyToId`) and its thread's first post (`rootId`), or, in a
 * thread under a news story or a tool, the item it hangs from (`target`).
 */
const communityPostSchema = new Schema(
	{
		authorId: { type: String, required: true, index: true },
		authorHandle: { type: String, required: true },
		authorName: { type: String, required: true },
		ownerPublic: { type: Boolean, required: true, default: true },
		type: {
			type: String,
			enum: COMMUNITY_POST_RECORD_TYPES,
			required: true,
		},
		// Empty only on a deleted post kept so its replies stay in their thread.
		body: { type: String, default: "", trim: true, maxlength: 2000 },
		// Set only on the post of an article, whose `body` is then the title
		// and the first words, for what reads posts as plain text.
		article: { type: articleCardSchema, default: undefined },
		// Up to four photos, in the order they show. Left out when there are none.
		attachments: { type: [postAttachmentSchema], default: undefined },
		// Left out on a post that was never changed.
		edit: { type: editSchema, default: undefined },
		// Made by the composer for one sending, so trying again after a lost
		// answer finds this post. Left out when none was sent; never public.
		postKey: { type: String },
		projectId: { type: String },
		tags: { type: [String], default: [] },
		likedBy: { type: [String], default: [] },
		// The author's "Allow reactions" switch. Left out until they set it:
		// then an article takes reactions and any other post does not. A reply
		// follows the first post of its thread.
		allowReactions: { type: Boolean },
		// Kept while the switch is off, so turning it on brings them back.
		reactions: { type: [reactionSchema], default: undefined },
		reactionAlerts: { type: [reactionAlertSchema], default: undefined },
		replyToId: { type: String, default: null },
		rootId: { type: String, default: null },
		target: { type: replyTargetSchema, default: null },
		// Direct replies that are published and not deleted.
		replyCount: { type: Number, default: 0 },
		// Opens of the post page, kept by recordContentView.
		viewCount: { type: Number, default: 0 },
		uniqueViewCount: { type: Number, default: 0 },
		deletedAt: { type: Date, default: null },
		// Since when the alerts about this post wait for the automatic check.
		// Left out once they went out or were dropped (alerts/waiting-alerts.ts).
		alertsWaitSince: { type: Date, default: undefined },
		migratedFrom: { type: migratedFromSchema, default: undefined },
		status: {
			type: String,
			enum: ["published", "hidden"],
			default: "published",
		},
	},
	{ timestamps: true }
);

communityPostSchema.index({ status: 1, ownerPublic: 1, createdAt: -1 });
communityPostSchema.index({
	status: 1,
	ownerPublic: 1,
	likedBy: 1,
	createdAt: -1,
});
// A person's own posts, newest first: their page and their posting streak.
communityPostSchema.index({ authorId: 1, createdAt: -1 });
// One post per sending of one person, however often the browser tries.
communityPostSchema.index(
	{ authorId: 1, postKey: 1 },
	{
		unique: true,
		partialFilterExpression: { postKey: { $type: "string" } },
	}
);
// The posts of a followed tag, newest first.
communityPostSchema.index({
	tags: 1,
	status: 1,
	ownerPublic: 1,
	createdAt: -1,
});
// The posts one person liked, last changed first: the signals of For You.
communityPostSchema.index({ likedBy: 1, updatedAt: -1 });
communityPostSchema.index({ alertsWaitSince: 1 }, { sparse: true });
communityPostSchema.index({ rootId: 1, createdAt: 1 });
communityPostSchema.index({ replyToId: 1, createdAt: 1 });
communityPostSchema.index({
	"target.itemType": 1,
	"target.itemId": 1,
	createdAt: 1,
});
// Keyword search of the composer: tags weigh more than the body. Exported so
// the sync script (scripts/sync-text-indexes.ts) builds the same index.
export const COMMUNITY_POST_TEXT_INDEX = {
	fields: { body: "text", tags: "text" },
	weights: { tags: 3, body: 1 },
} as const;
communityPostSchema.index(COMMUNITY_POST_TEXT_INDEX.fields, {
	weights: COMMUNITY_POST_TEXT_INDEX.weights,
});

const CommunityPost =
	mongoose.models.CommunityPost ??
	mongoose.model("CommunityPost", communityPostSchema);

export type CommunityPostRecord = mongoose.InferSchemaType<
	typeof communityPostSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { CommunityPost };
