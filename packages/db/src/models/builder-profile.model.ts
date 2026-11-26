import mongoose from "mongoose";

const { Schema } = mongoose;

const builderProfileSchema = new Schema(
	{
		userId: { type: String, required: true, unique: true, index: true },
		handle: {
			type: String,
			required: true,
			unique: true,
			lowercase: true,
			trim: true,
		},
		displayName: { type: String, required: true, trim: true, maxlength: 80 },
		accountType: {
			type: String,
			enum: ["builder", "employer"],
			required: true,
			default: "builder",
		},
		headline: { type: String, default: "", maxlength: 120 },
		bio: { type: String, default: "", maxlength: 600 },
		isPublic: { type: Boolean, default: true },
		location: { type: String, default: "", maxlength: 80 },
		skills: { type: [String], default: [] },
		openToWork: { type: Boolean, default: false },
		websiteUrl: { type: String },
	},
	{ timestamps: true }
);

const BuilderProfile =
	mongoose.models.BuilderProfile ??
	mongoose.model("BuilderProfile", builderProfileSchema);

export type BuilderProfileRecord = mongoose.InferSchemaType<
	typeof builderProfileSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { BuilderProfile };
