import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import mongoose from "mongoose";

const { Schema } = mongoose;

// One entry of a shared stack. The name, tagline and link are kept as they
// were when the stack was shared, so an entry that later leaves the catalog
// still shows by name.
const sharedStackItemSchema = new Schema(
	{
		entryId: { type: Schema.Types.ObjectId, ref: "Entry", required: true },
		kind: { type: String, enum: CATALOG_ENTRY_KINDS, required: true },
		slug: { type: String, required: true },
		name: { type: String, required: true, maxlength: 200 },
		tagline: { type: String, default: "", maxlength: 500 },
		href: { type: String, required: true, maxlength: 500 },
	},
	{ _id: false }
);

// A list of catalog entries somebody shared from their Stack. It holds no
// notes: the instructions of the Stack stay in the owner's browser.
const sharedStackSchema = new Schema(
	{
		// The id in the link: short, random and not guessable.
		publicId: { type: String, required: true, unique: true },
		ownerId: { type: String, required: true },
		title: { type: String, required: true, trim: true, maxlength: 80 },
		description: { type: String, default: "", trim: true, maxlength: 280 },
		items: { type: [sharedStackItemSchema], default: [] },
		// Shown in the Stacks directory. Off for stacks shared before the
		// directory: their owners only ever made a link.
		listed: { type: Boolean, default: false },
	},
	{ timestamps: true }
);

// The owner's own list, last changed first, and the count behind the limit
// of stacks per account.
sharedStackSchema.index({ ownerId: 1, updatedAt: -1 });
// The Stacks directory: listed stacks, last changed first.
sharedStackSchema.index({ listed: 1, updatedAt: -1 });

const SharedStack =
	mongoose.models.SharedStack ??
	mongoose.model("SharedStack", sharedStackSchema);

export type SharedStackRecord = mongoose.InferSchemaType<
	typeof sharedStackSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { SharedStack };
