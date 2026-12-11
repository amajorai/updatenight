import mongoose from "mongoose";

const { Schema } = mongoose;

/** The automatic feed rows people can like and reply to. */
export const ITEM_REACTION_TYPES = ["news", "entry"] as const;

/**
 * The likes of one automatic feed row: a news story or a catalog entry (a
 * tool, an MCP server, a skill). The row itself belongs to the catalog, so
 * its likes live here, made on the first like. Its replies are posts whose
 * `target` names the row.
 */
const itemReactionSchema = new Schema(
	{
		itemType: { type: String, enum: ITEM_REACTION_TYPES, required: true },
		itemId: { type: String, required: true },
		likedBy: { type: [String], default: [] },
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
