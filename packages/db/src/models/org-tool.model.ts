import mongoose from "mongoose";

const { Schema } = mongoose;

const orgToolSchema = new Schema(
	{
		orgId: { type: String, required: true, index: true },
		brandId: { type: Schema.Types.ObjectId, ref: "Brand" },
		url: { type: String, required: true },
		name: { type: String },
		tagline: { type: String },
		ogImage: { type: String },
		repoUrl: { type: String },
		ownedByOrg: { type: Boolean, default: false },
		aiProcessed: { type: Boolean, default: false },
		status: {
			type: String,
			enum: ["draft", "processing", "ready"],
			default: "draft",
		},
		submittedPublicly: { type: Boolean, default: false },
	},
	{ timestamps: true }
);

const OrgTool =
	mongoose.models.OrgTool ?? mongoose.model("OrgTool", orgToolSchema);

export { OrgTool };
