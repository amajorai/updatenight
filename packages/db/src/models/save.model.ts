import mongoose from "mongoose";

const { Schema } = mongoose;

const saveSchema = new Schema(
	{
		userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
		entryId: { type: Schema.Types.ObjectId, ref: "Entry", required: true },
		tags: { type: [String], default: [] },
		note: { type: String, maxlength: 4096 },
	},
	{ timestamps: true }
);

saveSchema.index({ userId: 1, entryId: 1 }, { unique: true });
saveSchema.index({ userId: 1, createdAt: -1 });

const Save = mongoose.models.Save ?? mongoose.model("Save", saveSchema);

export { Save };
