import mongoose from "mongoose";

const { Schema } = mongoose;

const collectionSchema = new Schema(
	{
		userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
		name: { type: String, required: true, maxlength: 100 },
	},
	{ timestamps: true }
);

collectionSchema.index({ userId: 1, createdAt: -1 });

const Collection =
	mongoose.models.Collection ?? mongoose.model("Collection", collectionSchema);

export { Collection };
