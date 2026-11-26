import mongoose from "mongoose";

const { Schema } = mongoose;

const saveSchema = new Schema(
	{
		userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
		entryId: { type: Schema.Types.ObjectId, ref: "Entry", required: true },
		// Set to the organization ID when this is a shared team library save
		organizationId: { type: String, default: null },
		tags: { type: [String], default: [] },
		note: { type: String, maxlength: 4096 },
		collectionIds: {
			type: [{ type: Schema.Types.ObjectId, ref: "Collection" }],
			default: [],
		},
		// Slot of a personal save under the free save cap, 0 to freeSaveMax - 1.
		// Written only by the personal library on a MongoDB without
		// transactions, where the unique index below holds the cap.
		freeSaveSlot: { type: Number, min: 0, select: false },
	},
	{ timestamps: true }
);

// Personal saves: one per user+entry
saveSchema.index(
	{ userId: 1, entryId: 1 },
	{ unique: true, partialFilterExpression: { organizationId: null } }
);
// Team saves: one per org+entry (who added it is tracked via userId)
saveSchema.index(
	{ organizationId: 1, entryId: 1 },
	{ unique: true, sparse: true }
);
// Free save cap without a transaction: one save per user and slot
saveSchema.index(
	{ userId: 1, freeSaveSlot: 1 },
	{
		unique: true,
		partialFilterExpression: { freeSaveSlot: { $exists: true } },
	}
);
saveSchema.index({ userId: 1, createdAt: -1 });
saveSchema.index({ organizationId: 1, createdAt: -1 });

const Save = mongoose.models.Save ?? mongoose.model("Save", saveSchema);

export { Save };
