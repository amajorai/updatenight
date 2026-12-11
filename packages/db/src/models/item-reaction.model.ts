import mongoose from "mongoose";
import { commentSchema } from "./community-post.model.ts";

const { Schema } = mongoose;

/** The automatic feed rows people can like and reply to. */
export const ITEM_REACTION_TYPES = ["news", "entry"] as const;

/**
 * The likes and replies of one automatic feed row: a news story or a catalog
 * entry (a tool, an MCP server, a skill). The row itself belongs to the
 * catalog, so its reactions live here, made on the first like or reply.
 */
const itemReactionSchema = new Schema(
	{
		itemType: { type: String, enum: ITEM_REACTION_TYPES, required: true },
		itemId: { type: String, required: true },
		likedBy: { type: [String], default: [] },
		comments: { type: [commentSchema], default: [] },
	},
	{ timestamps: true }
);

itemReactionSchema.index({ itemType: 1, itemId: 1 }, { unique: true });

const ItemReaction =
	mongoose.models.ItemReaction ??
	mongoose.model("ItemReaction", itemReactionSchema);

export type ItemReactionRecord = mongoose.InferSchemaType<
	typeof itemReactionSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { ItemReaction };
