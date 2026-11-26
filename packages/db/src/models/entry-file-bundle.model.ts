import type { InstallFile } from "@updatenight/types/catalog-store";
import mongoose from "mongoose";

const { Schema } = mongoose;

export interface EntryFileBundleRecord {
	entryId: mongoose.Types.ObjectId;
	files: InstallFile[];
	integrationPlan?: string;
}

const installFileSchema = new Schema(
	{
		content: { type: String, required: true },
		path: { type: String, required: true },
	},
	{ _id: false }
);

const entryFileBundleSchema = new Schema<EntryFileBundleRecord>(
	{
		entryId: {
			type: Schema.Types.ObjectId,
			ref: "Entry",
			required: true,
			unique: true,
		},
		files: { type: [installFileSchema], default: [], required: true },
		integrationPlan: { type: String },
	},
	{ timestamps: true }
);

const EntryFileBundle: mongoose.Model<EntryFileBundleRecord> =
	mongoose.models.EntryFileBundle ??
	mongoose.model<EntryFileBundleRecord>(
		"EntryFileBundle",
		entryFileBundleSchema
	);

export { EntryFileBundle };
