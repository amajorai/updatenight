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
	},
	{ timestamps: true }
);

// Personal saves: one per user+entry
saveSchema.index(
	{ userId: 1, entryId: 1 },
	{ unique: true, partialFilterExpression: { organizationId: null } }
);
// Team saves: one per org+entry (who added it is tracked via userId). Only
// rows of a team are in the index: a sparse one also holds personal saves,
// whose organizationId is null, and then lets one person save an entry. The
// name differs from the old index, so it can be built while that one exists.
saveSchema.index(
	{ organizationId: 1, entryId: 1 },
	{
		name: "one_team_save_per_entry",
		unique: true,
		partialFilterExpression: { organizationId: { $type: "string" } },
	}
);
saveSchema.index({ userId: 1, createdAt: -1 });
saveSchema.index({ organizationId: 1, createdAt: -1 });
// Save counts per entry (badges and embed cards).
saveSchema.index({ entryId: 1 });

const Save = mongoose.models.Save ?? mongoose.model("Save", saveSchema);

export { Save };
