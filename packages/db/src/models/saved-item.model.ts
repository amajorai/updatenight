import mongoose from "mongoose";

const { Schema } = mongoose;

/** What people save besides catalog entries, whose saves are in `Save`. */
export const SAVED_ITEM_TYPES = ["news", "post"] as const;

/**
 * One save of a community post or a news story by one person. A save goes
 * when the person takes it back; one whose post or story is gone stays, and
 * the Library leaves it out.
 */
const savedItemSchema = new Schema(
	{
		userId: { type: String, required: true },
		itemType: { type: String, enum: SAVED_ITEM_TYPES, required: true },
		itemId: { type: String, required: true },
	},
	{ timestamps: { createdAt: true, updatedAt: false } }
);

// One save per person and item, also when two requests arrive together.
savedItemSchema.index({ userId: 1, itemType: 1, itemId: 1 }, { unique: true });
// The saves of a person, the last one first.
savedItemSchema.index({ userId: 1, _id: -1 });

const SavedItem =
	mongoose.models.SavedItem ?? mongoose.model("SavedItem", savedItemSchema);

export type SavedItemRecord = mongoose.InferSchemaType<
	typeof savedItemSchema
> & {
	_id: mongoose.Types.ObjectId;
	createdAt: Date;
};

export { SavedItem };
